import { createHash, randomUUID } from 'node:crypto'
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs'
import { resolve } from 'node:path'

export type OperationCheckpointStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'indeterminate'

export interface OperationCheckpoint {
  schemaVersion: 1
  runId: string
  operationId: string
  operationVersion?: string
  stage: string
  operationName: string
  inputFingerprint: string
  promptFingerprint: string
  dependencyFingerprints?: Record<string, string>
  outputIntegrityHash?: string
  provider?: string
  model?: string
  status: OperationCheckpointStatus
  output?: unknown
  completionTimestamp?: string
  validationMetadata?: {
    validator: string
    valid: true
    validatedAt: string
  }
  gatewayCall?: {
    requestId?: string
    provider?: string
    model?: string
    task?: string
    promptVersion?: string
    status: 'succeeded'
    attemptCount?: number
    durationMs?: number
    usage?: {
      promptTokens: number
      completionTokens: number
      totalTokens: number
    }
    usageEstimated?: boolean
    estimatedCostUsd?: number
    chargedCostUsd?: number
    recordedAt?: string
  }
  failure?: {
    disposition: 'provider-response' | 'transport-indeterminate' | 'timeout-indeterminate' | 'validation-failed' | 'local-failure' | 'process-restart-indeterminate'
    upstreamStatus?: number
    providerErrorCode?: string | number
    providerErrorType?: string
    attemptCount?: number
    durationMs?: number
    timeoutClassified?: boolean
    retryAfter?: string
    requestId?: string
    providerRequestId?: string
  }
  updatedAt: string
  integrityHash: string
}

export interface OperationCheckpointIdentity {
  runId: string
  operationId: string
  operationVersion?: string
  stage: string
  operationName: string
  inputFingerprint: string
  promptFingerprint: string
  dependencyFingerprints?: Record<string, string>
  provider?: string
  model?: string
}

export class OperationCheckpointError extends Error {
  constructor(
    readonly code: 'CHECKPOINT_INTEGRITY_ERROR' | 'CHECKPOINT_FINGERPRINT_MISMATCH' | 'CHECKPOINT_NOT_REUSABLE',
    message: string,
  ) {
    super(message)
    this.name = 'OperationCheckpointError'
  }
}

export class ResumeLockError extends Error {
  readonly code = 'RESUME_ALREADY_IN_PROGRESS'
  constructor(message = 'A resume is already active or its lock state is indeterminate.') {
    super(message)
    this.name = 'ResumeLockError'
  }
}

const dataDirectory = resolve(process.env.TEXTFX_AGENT_DATA_DIR || resolve(process.cwd(), 'data', 'agent-state'))
const checkpointsDirectory = resolve(dataDirectory, 'operation-checkpoints')
const resumeLocksDirectory = resolve(dataDirectory, 'resume-locks')
const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const operationIdPattern = /^[a-z0-9][a-z0-9._-]{0,127}$/

function assertIdentifiers(runId: string, operationId?: string): void {
  if (!runIdPattern.test(runId)) throw new Error('Invalid run ID for operation checkpoint.')
  if (operationId !== undefined && !operationIdPattern.test(operationId)) {
    throw new Error('Invalid operation ID for checkpoint persistence.')
  }
}

function checkpointPath(runId: string, operationId: string): string {
  assertIdentifiers(runId, operationId)
  return resolve(checkpointsDirectory, runId, `${operationId}.json`)
}

function lockPath(runId: string): string {
  assertIdentifiers(runId)
  return resolve(resumeLocksDirectory, `${runId}.lock`)
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue((value as Record<string, unknown>)[key])]))
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function hashOperationOutput(output: unknown): string {
  return createHash('sha256').update(JSON.stringify(stableValue(output))).digest('hex')
}

function hashCheckpoint(checkpoint: Omit<OperationCheckpoint, 'integrityHash'> | OperationCheckpoint): string {
  const { integrityHash: _integrityHash, ...contents } = checkpoint as OperationCheckpoint
  return createHash('sha256').update(JSON.stringify(stableValue(contents))).digest('hex')
}

function validFingerprint(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

function validateCheckpoint(checkpoint: OperationCheckpoint, runId: string, operationId: string): void {
  if (
    checkpoint.schemaVersion !== 1 ||
    checkpoint.runId !== runId ||
    checkpoint.operationId !== operationId ||
    typeof checkpoint.stage !== 'string' ||
    !checkpoint.stage ||
    typeof checkpoint.operationName !== 'string' ||
    !checkpoint.operationName ||
    !validFingerprint(checkpoint.inputFingerprint) ||
    !validFingerprint(checkpoint.promptFingerprint) ||
    (checkpoint.operationVersion !== undefined && (typeof checkpoint.operationVersion !== 'string' || !checkpoint.operationVersion.trim())) ||
    (checkpoint.dependencyFingerprints !== undefined && (!isRecord(checkpoint.dependencyFingerprints) || Object.values(checkpoint.dependencyFingerprints).some(value => !validFingerprint(value)))) ||
    (checkpoint.outputIntegrityHash !== undefined && !validFingerprint(checkpoint.outputIntegrityHash)) ||
    !['pending', 'in_progress', 'completed', 'failed', 'indeterminate'].includes(checkpoint.status) ||
    typeof checkpoint.updatedAt !== 'string' ||
    !validFingerprint(checkpoint.integrityHash) ||
    checkpoint.integrityHash !== hashCheckpoint(checkpoint)
  ) {
    throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Checkpoint ${operationId} failed schema or integrity validation.`)
  }
  if (checkpoint.status === 'completed') {
    if (
      checkpoint.output === undefined ||
      typeof checkpoint.completionTimestamp !== 'string' ||
      checkpoint.validationMetadata?.valid !== true ||
      typeof checkpoint.validationMetadata.validator !== 'string' ||
      typeof checkpoint.validationMetadata.validatedAt !== 'string'
    ) {
      throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Completed checkpoint ${operationId} lacks validated output metadata.`)
    }
    if (checkpoint.outputIntegrityHash !== undefined && checkpoint.outputIntegrityHash !== hashOperationOutput(checkpoint.output)) {
      throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Completed checkpoint ${operationId} has a mismatched output integrity hash.`)
    }
  } else if (checkpoint.output !== undefined || checkpoint.completionTimestamp !== undefined || checkpoint.validationMetadata !== undefined) {
    throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Non-completed checkpoint ${operationId} contains completed output.`)
  }
  if ((checkpoint.status === 'failed' || checkpoint.status === 'indeterminate') && !checkpoint.failure) {
    throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Checkpoint ${operationId} is ${checkpoint.status} without failure metadata.`)
  }
}

function readCheckpointFile(filePath: string, runId: string, operationId: string): OperationCheckpoint {
  let checkpoint: OperationCheckpoint
  try {
    checkpoint = JSON.parse(readFileSync(filePath, 'utf8')) as OperationCheckpoint
  } catch {
    throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Checkpoint ${operationId} could not be decoded.`)
  }
  validateCheckpoint(checkpoint, runId, operationId)
  return checkpoint
}

function atomicWriteCheckpoint(checkpoint: Omit<OperationCheckpoint, 'integrityHash'>): OperationCheckpoint {
  const target = checkpointPath(checkpoint.runId, checkpoint.operationId)
  mkdirSync(resolve(checkpointsDirectory, checkpoint.runId), { recursive: true, mode: 0o700 })
  const complete: OperationCheckpoint = { ...checkpoint, integrityHash: hashCheckpoint(checkpoint) }
  validateCheckpoint(complete, checkpoint.runId, checkpoint.operationId)
  const temporary = `${target}.${randomUUID()}.tmp`
  let descriptor: number | undefined
  try {
    descriptor = openSync(temporary, 'wx', 0o600)
    writeSync(descriptor, JSON.stringify(complete))
    fsyncSync(descriptor)
    closeSync(descriptor)
    descriptor = undefined
    renameSync(temporary, target)
  } finally {
    if (descriptor !== undefined) closeSync(descriptor)
    try { rmSync(temporary, { force: true }) } catch { /* Preserve the prior checkpoint if temporary cleanup fails. */ }
  }
  return complete
}

const allowedTransitions: Record<OperationCheckpointStatus, OperationCheckpointStatus[]> = {
  pending: ['pending', 'in_progress'],
  in_progress: ['failed', 'indeterminate', 'completed'],
  completed: ['completed'],
  failed: ['failed'],
  indeterminate: ['indeterminate'],
}

export function getOperationCheckpoint(runId: string, operationId: string): OperationCheckpoint | undefined {
  const filePath = checkpointPath(runId, operationId)
  if (!existsSync(filePath)) return undefined
  return readCheckpointFile(filePath, runId, operationId)
}

export function listOperationCheckpoints(runId: string): OperationCheckpoint[] {
  assertIdentifiers(runId)
  const directory = resolve(checkpointsDirectory, runId)
  if (!existsSync(directory)) return []
  return readdirSync(directory)
    .filter(name => operationIdPattern.test(name.replace(/\.json$/, '')) && name.endsWith('.json'))
    .map(name => readCheckpointFile(resolve(directory, name), runId, name.slice(0, -5)))
    .sort((a, b) => a.operationId.localeCompare(b.operationId))
}

export function saveOperationCheckpoint(checkpoint: Omit<OperationCheckpoint, 'integrityHash'>): OperationCheckpoint {
  const target = checkpointPath(checkpoint.runId, checkpoint.operationId)
  const existing = existsSync(target) ? readCheckpointFile(target, checkpoint.runId, checkpoint.operationId) : undefined
  if (!existing && checkpoint.status !== 'pending') {
    throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', 'A checkpoint must begin in pending state.')
  }
  if (existing) {
    const sameIdentity = existing.stage === checkpoint.stage
      && existing.operationName === checkpoint.operationName
      && existing.inputFingerprint === checkpoint.inputFingerprint
      && existing.promptFingerprint === checkpoint.promptFingerprint
      && (existing.operationVersion || null) === (checkpoint.operationVersion || null)
      && JSON.stringify(stableValue(existing.dependencyFingerprints || {})) === JSON.stringify(stableValue(checkpoint.dependencyFingerprints || {}))
    if (!sameIdentity) {
      throw new OperationCheckpointError('CHECKPOINT_FINGERPRINT_MISMATCH', `Checkpoint ${checkpoint.operationId} does not match the current run inputs.`)
    }
    if (!allowedTransitions[existing.status].includes(checkpoint.status)) {
      throw new OperationCheckpointError('CHECKPOINT_NOT_REUSABLE', `Checkpoint ${checkpoint.operationId} cannot transition from ${existing.status} to ${checkpoint.status}.`)
    }
    if (existing.status === 'completed' && hashCheckpoint(existing) !== hashCheckpoint(checkpoint)) {
      throw new OperationCheckpointError('CHECKPOINT_NOT_REUSABLE', `Completed checkpoint ${checkpoint.operationId} is immutable.`)
    }
  }
  return atomicWriteCheckpoint(checkpoint)
}

export function assertCheckpointIdentity(checkpoint: OperationCheckpoint, identity: OperationCheckpointIdentity): void {
  if (
    checkpoint.runId !== identity.runId ||
    checkpoint.operationId !== identity.operationId ||
    checkpoint.stage !== identity.stage ||
    checkpoint.operationName !== identity.operationName ||
    checkpoint.inputFingerprint !== identity.inputFingerprint ||
    checkpoint.promptFingerprint !== identity.promptFingerprint ||
    (identity.operationVersion !== undefined && checkpoint.operationVersion !== identity.operationVersion) ||
    (identity.dependencyFingerprints !== undefined &&
      JSON.stringify(stableValue(checkpoint.dependencyFingerprints || {})) !== JSON.stringify(stableValue(identity.dependencyFingerprints))) ||
    (identity.provider !== undefined && checkpoint.provider !== identity.provider) ||
    (identity.model !== undefined && checkpoint.model !== identity.model)
  ) {
    throw new OperationCheckpointError('CHECKPOINT_FINGERPRINT_MISMATCH', `Checkpoint ${identity.operationId} does not match the current run inputs.`)
  }
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

export function acquireRunResumeLock(runId: string): () => void {
  const target = lockPath(runId)
  mkdirSync(resumeLocksDirectory, { recursive: true, mode: 0o700 })
  const token = randomUUID()
  const lockRecord = JSON.stringify({ schemaVersion: 1, pid: process.pid, host: process.env.COMPUTERNAME || 'unknown', token, acquiredAt: new Date().toISOString() })

  for (let attempt = 0; attempt < 2; attempt++) {
    let descriptor: number
    try {
      descriptor = openSync(target, 'wx', 0o600)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      let existing: { pid?: unknown; host?: unknown }
      try {
        existing = JSON.parse(readFileSync(target, 'utf8')) as { pid?: unknown; host?: unknown }
      } catch {
        throw new ResumeLockError()
      }
      if (
        existing.host !== (process.env.COMPUTERNAME || 'unknown') ||
        typeof existing.pid !== 'number' ||
        !Number.isSafeInteger(existing.pid) ||
        processIsAlive(existing.pid)
      ) {
        throw new ResumeLockError()
      }
      const stalePath = `${target}.${randomUUID()}.stale`
      try {
        renameSync(target, stalePath)
        rmSync(stalePath, { force: true })
      } catch (renameError) {
        if ((renameError as NodeJS.ErrnoException).code !== 'ENOENT') throw new ResumeLockError()
      }
      continue
    }

    try {
      writeSync(descriptor, lockRecord)
      fsyncSync(descriptor)
    } catch (error) {
      closeSync(descriptor)
      try { rmSync(target, { force: true }) } catch { /* Preserve the original lock error. */ }
      throw error
    }
    let released = false
    return () => {
      if (released) return
      released = true
      closeSync(descriptor)
      try {
        const current = JSON.parse(readFileSync(target, 'utf8')) as { token?: unknown }
        if (current.token === token) rmSync(target, { force: true })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
  }
  throw new ResumeLockError()
}

export function acquireRunExecutionLock(runId: string): () => void {
  return acquireRunResumeLock(runId)
}

export function markInProgressCheckpointsIndeterminate(runId: string): OperationCheckpoint[] {
  const changed: OperationCheckpoint[] = []
  for (const checkpoint of listOperationCheckpoints(runId)) {
    if (checkpoint.status !== 'in_progress') continue
    changed.push(saveOperationCheckpoint({
      ...checkpoint,
      status: 'indeterminate',
      output: undefined,
      completionTimestamp: undefined,
      validationMetadata: undefined,
      failure: { disposition: 'process-restart-indeterminate' },
      updatedAt: new Date().toISOString(),
    }))
  }
  return changed
}
