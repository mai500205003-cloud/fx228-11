# Step 02 — Read-only pipeline audit

فحص قراءة فقط للكود الحالي في `backend/src/modules` و`backend/src/gateway`. لا يتضمن هذا التقرير استدعاء مزود.

## ما شوهد مباشرة

### تمرير حقائق البريف والقيود

- `createCanonicalContext` يستخرج حقولاً منظّمة، ومنها الحقائق والقيود، ويحتفظ أيضاً بالنص الخام. يعرض `formatCanonicalContext` الحقول المنظّمة ثم `FULL_BRIEF`: [canonical-context.ts](../../backend/src/modules/canonical-context.ts) (94، 138، 162–184).
- يضيف `formatStrategicGrounding` تحديات البريف والقيود، مع توجيهات تمنع إضافة منتجات أو مزايا أو ادعاءات أو صيغ غير مصرّح بها: [canonical-context.ts](../../backend/src/modules/canonical-context.ts) (207–221).
- تمرر مرحلة Insight السياق المنظّم وتعليمات grounding، كما تضيف `appendUntrustedReferenceData` السياق القانوني والتوجيهات إلى طلبات التوليد الأولية: [insight-generator.ts](../../backend/src/modules/insight-generator.ts) (41–48)، [lateral-thinking-agent.ts](../../backend/src/modules/lateral-thinking-agent.ts) (161–180).
- برومبتا Concept وScript يضعان السياق القانوني وgrounding معاً؛ وبرومبت الصورة يستخدم `appendUntrustedReferenceData`: [concept-mapper.ts](../../backend/src/modules/concept-mapper.ts) (49)، [script-writer.ts](../../backend/src/modules/script-writer.ts) (38)، [visual-prompt-generator.ts](../../backend/src/modules/visual-prompt-generator.ts) (72).
- تضيف Discovery تعليمات العدسة إلى `problem` و`target` قبل توليد كل مفهوم: [discovery-engine.ts](../../backend/src/modules/discovery-engine.ts) (106–114).
- استكمال الحقول في `generateJson` يعيد الطلب الأصلي والنتيجة الجزئية، ولا يستدعي `appendUntrustedReferenceData` مرة أخرى؛ في المقابل، استكمال Concept وScript يعيد `formatCanonicalContext`: [lateral-thinking-agent.ts](../../backend/src/modules/lateral-thinking-agent.ts) (195–199)، [concept-mapper.ts](../../backend/src/modules/concept-mapper.ts) (64)، [script-writer.ts](../../backend/src/modules/script-writer.ts) (49).

### الفحص بعد التوليد

- `findGroundingViolations` يقارن أنماطاً محددة في الناتج مع نص البريف؛ القائمة تشمل فئات مثل التطبيقات والتقنيات التفاعلية والعروض وبعض الادعاءات: [canonical-context.ts](../../backend/src/modules/canonical-context.ts) (225–273).
- Insight يستبدل الناتج بمخرج fallback عند وجود مخالفة مرصودة: [insight-generator.ts](../../backend/src/modules/insight-generator.ts) (78–81)، وكذلك مسار تركيب Insight: [lateral-thinking-agent.ts](../../backend/src/modules/lateral-thinking-agent.ts) (576–579).
- Concept وScript يستدعيان `validateStrategicGrounding`، ثم يرجعان إلى fallback عند الخطأ: [concept-mapper.ts](../../backend/src/modules/concept-mapper.ts) (105–119)، [script-writer.ts](../../backend/src/modules/script-writer.ts) (81–100).

### التقييم والاختيار

- درجة Discovery تجمع توافق الكلمات مع الـInsight (`45%`)، والتميّز النصي عن المرشحين (`35%`)، واكتمال سبعة حقول (`20%`). تُرتب المرشحات وتُعاد الأولى كاختيار أولي: [discovery-engine.ts](../../backend/src/modules/discovery-engine.ts) (132–161).
- Creative Court يطلب درجات من النموذج لستة معايير بأوزان مجموعها 100، ويحسب الخادم المجموع الموزون ويتحقق من صلاحية الدرجات: [creative-court.ts](../../backend/src/modules/creative-court.ts) (55–97، 114–162).
- يتحقق Creative Court من أن المرشح المختار مقبول وله أعلى درجة بين المرشحين المقبولين. كما أن دالة `fallbackCourtDecision` ترتب حسب درجة Discovery وتختار الأعلى: [creative-court.ts](../../backend/src/modules/creative-court.ts) (157–181).

### البوابة

- يرسل موائم المزود `systemPrompt` و`prompt` كرسالتَي system وuser: [provider-adapters.ts](../../backend/src/gateway/provider-adapters.ts) (289). لم يظهر في هذا المسار فحص grounding للمحتوى.

## الاستنتاجات

- يحدث تكرار مقصود للمعلومات في بعض البرومبتات: الحقول المستخرجة، ونص البريف الكامل، ثم تعليمات grounding التي تعيد ذكر القيود.
- الفحص بعد التوليد لا يساوي رفضاً دلالياً لكل عنصر غير وارد في البريف؛ نطاقه مقيد بالأنماط المذكورة. السلوك المرصود في مراحل التوليد هو fallback عند التقاط مخالفة، لا رفض موحد لكل عنصر غير مذكور.
- لا يمكن الجزم بأن كل اقتراح تفاعلي أو عرض غير مصرح به سيُلتقط؛ التعليمات أوسع من قائمة الأنماط المستخدمة في الفحص.
- تقييم Discovery يعتمد جزئياً على وجود الحقول وجزئياً على محتواها النصي. تقييم Court يعتمد على درجات المحتوى التي يعيدها النموذج، بينما يحسب الخادم أوزانها ويتحقق من شكلها.
- الاختيار الأولي موجود في Discovery، وحكم المرشح النهائي داخل Creative Court؛ لا يثبت هذا وحده كيفية استهلاك الخدمة المنسّقة للقرار خارج الملفات المفحوصة.

## ما لم أتحقق منه

- لم أستدعِ مزوداً ولم أختبر مخرجات حية؛ لذلك لم أتحقق من مخرجات نموذج بعينه.
- لم أختبر شمول أنماط grounding لكل لغة أو صياغة ممكنة.
- لم أفحص ربط قرار Creative Court بالخدمة المنسّقة خارج النطاق المطلوب.
