/**
 * Programmatic SEO — Experts (AI agents).
 * Pages: /experts and /experts/[slug]
 *
 * Each "expert" is one of Kalmeron's specialized agents, surfaced as a
 * dedicated landing page with its own SEO, capabilities, and use cases.
 */

export interface Expert {
  /** URL slug. Kept stable for SEO even where it does not match an agent id. */
  slug: string;
  /**
   * The real agent behind this page, as registered in AgentRegistry.
   * `test/experts.test.ts` asserts every one of these exists, so a renamed or
   * deleted agent fails CI instead of leaving a page selling a capability that
   * is no longer there.
   */
  agentId: string;
  nameAr: string;
  roleAr: string;
  emoji: string;
  metaDescriptionAr: string;
  taglineAr: string;
  whatItDoesAr: string;
  capabilities: string[];
  exampleQuestions: string[];
  bestForAr: string[];
  relatedExpertSlugs: string[];
  relatedUseCaseSlugs: string[];
  keywords: string[];
  category: 'finance' | 'legal' | 'marketing' | 'product' | 'hr' | 'strategy';
}

export const EXPERTS: Expert[] = [
  {
    slug: 'cfo-agent',
    agentId: 'cfo-agent',
    nameAr: 'الـ CFO الافتراضي',
    roleAr: 'مدير مالي ذكي',
    emoji: '📊',
    metaDescriptionAr:
      'مسودة نموذج مالي بالعربية من الأرقام التي تعطيها أنت، مع بيان الافتراضات خلف كل رقم. لا يقرأ حساباتك ولا يتحقق من أرقام السوق.',
    taglineAr: 'مسودات مالية أولية لتراجعها قبل أي قرار',
    whatItDoesAr:
      'وكيل CFO يكتب لك مسودة نموذج مالي بالعربية (P&L، تدفق نقدي، نقطة تعادل) من الأرقام التي تعطيه إياها، ويبيّن الافتراضات التي بنى عليها كل رقم. لا يصل إلى حساباتك البنكية، ولا يجلب أرقام سوق، ومخرجاته مسودات تحتاج مراجعة محاسب قبل أي قرار أو إنفاق.',
    capabilities: [
      'مسودة نموذج مالي لـ 12 إلى 36 شهراً من أرقامك أنت',
      'بيان الافتراضات خلف كل رقم في النموذج',
      'حساب نقطة التعادل من الأرقام المعطاة لك',
      'مسودة استراتيجية تسعير لتراجعها بنفسك',
      'قائمة أسئلة ومستندات يجمعها لك قبل due diligence',
      'تنبيه صريح أن الأرقام تقديرية وتحتاج تحققاً',
    ],
    exampleQuestions: [
      'احسبلي نقطة التعادل لو فتحت مطعم سحابي بـ 200 ألف جنيه',
      'ابني نموذج مالي SaaS بـ MRR متوقع $5K في 12 شهر',
      'كم لازم أحصّل لكل مستخدم عشان أكون profitable؟',
      'حلّل cash burn لشركتي وقولي متى محتاج جولة تمويل',
    ],
    bestForAr: ['الستارت أبس قبل أول جولة تمويل', 'مؤسسي SaaS', 'مطاعم وF&B', 'تجارة إلكترونية'],
    relatedExpertSlugs: ['idea-validator', 'opportunity-radar'],
    relatedUseCaseSlugs: ['raise-seed-funding', 'pricing-strategy'],
    keywords: ['CFO', 'مدير مالي', 'نموذج مالي', 'financial model'],
    category: 'finance',
  },
  {
    slug: 'legal-guide',
    agentId: 'legal-guide',
    nameAr: 'الحارس القانوني',
    roleAr: 'مستشار قانوني للأعمال',
    emoji: '⚖️',
    metaDescriptionAr:
      'مسودات ومعلومات عامة عن قانون الشركات المصري وقانون 151 وعقود العمل والتراخيص، مع الإشارة إلى ما يحتاج مراجعة محامٍ مرخّص.',
    taglineAr: 'مسودات قانونية أولية تحتاج مراجعة محام',
    whatItDoesAr:
      'الحارس القانوني يكتب مسودات ومعلومات عامة عن قانون الشركات المصري، وقانون 151 لحماية البيانات، وعقود العمل، والتراخيص، ويشير في كل نقطة إلى ما يحتاج مراجعة محامٍ مرخّص. ليس استشارة قانونية ولا يغني عن محام.',
    capabilities: [
      'قراءة عقدك واقتراح البنود التي تحتاج مراجعة محام',
      'مسودة عقد عمل أو NDA لمراجعتها',
      'قائمة نقاط قد تخالف القانون 151 ليتحقق منها محام',
      'قائمة التراخيص المطلوبة على الأرجح حسب النشاط',
      'مقارنة أشكال الشركات (LLC، مساهمة، منطقة حرة) مع تحقق من السجل التجاري',
      'خطوات تسجيل علامة تجارية أو براءة، وحدود ما لا يغطيه',
    ],
    exampleQuestions: [
      'ما الفرق بين LLC وJoint Stock في مصر؟',
      'راجعلي عقد التوظيف ده وقولي إيه البنود الخطرة',
      'كيف أحمي علامتي التجارية في 5 دول عربية؟',
      'هل تطبيقي يحتاج رخصة من البنك المركزي؟',
    ],
    bestForAr: ['تأسيس شركة جديدة', 'فنتك يحتاج تراخيص', 'توسع للخليج', 'حماية الملكية الفكرية'],
    relatedExpertSlugs: ['compliance-officer', 'cfo-agent'],
    relatedUseCaseSlugs: ['launch-fintech-app', 'expand-to-saudi-uae'],
    keywords: ['قانوني', 'محامي', 'تراخيص', 'عقود', 'قانون 151'],
    category: 'legal',
  },
  {
    slug: 'idea-validator',
    agentId: 'idea-validator',
    nameAr: 'مدقق الأفكار',
    roleAr: 'محلل فكرة العمل',
    emoji: '💡',
    metaDescriptionAr:
      'حلّل فكرتك قبل أن تنفق جنيهاً واحداً. يقيّم السوق، المنافسين، الجدوى، ويعطيك go/no-go مع المبررات.',
    taglineAr: 'لا تبني منتج لا أحد يريده',
    whatItDoesAr:
      'مدقق الأفكار يقرأ فكرتك ويكتب لك خطة تحقّق مختصرة: حكم صريح (كمّل، حسّن، أو توقّف) مع سببه، قائمة مخاطر كل واحدة موسومة بأنها افتراض أو معلومة منك أو تحتاج تحقّقاً، وقائمة نقاط يجب أن تتحقق منها بنفسك قبل أن تصرف جنيهاً، وخطوات تالية بمدّة زمنية. لا يبحث في السوق ولا يجلب أرقاماً من مصادر: ما يكتبه اجتهاد نموذج لغوي، ويقول ذلك في كل نقطة.',
    capabilities: [
      'حكم واضح: proceed / refine / stop مع سبب مكتوب',
      'مخاطر موسومة: افتراض، معلومة منك، أو تحتاج تحقّقاً',
      'قائمة نقاط تحقّق قبل الإنفاق',
      'خطوات تالية بمدة زمنية وتكلفة تقديرية',
      'حفظ الخطة ومشاركتها برابط بعد تسجيل الدخول',
      'تنبيه صريح بأن الأرقام والمنافسين لم تُتحقّق من مصادر',
    ],
    exampleQuestions: [
      'فكرة عمل: تطبيق لتأجير الأدوات بين الجيران',
      'هل سوق دروب شيبينغ في مصر مشبع؟',
      'قيّم فكرة منصة learning للمصريين بالخليج',
      'منافسيّ من؟ ابحث في المنطقة العربية',
    ],
    bestForAr: ['قبل بناء MVP', 'قبل إنفاق ميزانية تسويق', 'قبل البحث عن مستثمر', 'لاتخاذ قرار pivot'],
    relatedExpertSlugs: ['mistake-shield', 'opportunity-radar', 'success-museum'],
    relatedUseCaseSlugs: ['validate-saas-idea', 'launch-cloud-restaurant'],
    keywords: ['تحقق فكرة', 'product market fit', 'دراسة جدوى', 'validation'],
    category: 'strategy',
  },
  {
    slug: 'marketing-orchestrator',
    agentId: 'cmo-agent',
    nameAr: 'مدير التسويق',
    roleAr: 'استراتيجي تسويق',
    emoji: '📣',
    metaDescriptionAr:
      'مسودة خطة تسويق 90 يوم ونصوص إعلانات بالعربية، ومؤشرات تتابعها بنفسك. لا يصل إلى حسابات إعلاناتك ولا يقرأ نتائج حملات حقيقية.',
    taglineAr: 'مسودة خطة تسويق 90 يوم لمراجعتها',
    whatItDoesAr:
      'مدير التسويق يكتب مسودة خطة 90 يوم، ونصوص إعلانات بالعربية، وقائمة مؤشرات تتابعها بنفسك. لا يصل إلى حسابات إعلاناتك، ولا يقرأ نتائج حملات حقيقية، وأي رقم يذكره اجتهاد يحتاج تحققاً من بياناتك.',
    capabilities: [
      'مسودة خطة تسويق 90 يوم',
      'نصوص إعلانات بالعربية لـ Meta وTikTok وGoogle لمراجعتها',
      'أفكار كلمات مفتاحية بالعربية تتحقق منها بأدوات البحث',
      'طريقة حساب CAC وLTV بأرقامك أنت',
      'مسودة funnel تحويل لتراجعها',
      'أفكار شراكات ومؤثرين تحتاج تحققاً منك',
    ],
    exampleQuestions: [
      'ابني خطة تسويق لمتجر فاشن D2C بميزانية 50 ألف جنيه/شهر',
      'اكتبلي 5 إعلانات Meta لتطبيق توصيل طعام',
      'إيه أفضل قنوات التسويق لشركة B2B SaaS في مصر؟',
      'حللي حملتي وقولي ليه الـ CAC مرتفع',
    ],
    bestForAr: ['ستارت أبس B2C', 'تجارة إلكترونية', 'إطلاق منتج جديد', 'إعادة استهداف العملاء'],
    relatedExpertSlugs: ['cfo-agent', 'idea-validator'],
    relatedUseCaseSlugs: ['build-content-marketing', 'build-ecommerce-store'],
    keywords: ['تسويق', 'marketing', 'Meta ads', 'حملات إعلانية'],
    category: 'marketing',
  },
  {
    slug: 'opportunity-radar',
    agentId: 'opportunity-radar',
    nameAr: 'رادار الفرص',
    roleAr: 'محلل فرص ومستجدات',
    emoji: '🔭',
    metaDescriptionAr:
      'مسودة قراءة لقطاعات MENA: أفكار فرص وفجوات محتملة وأسئلة تتحقق منها. لا يتصل بقواعد بيانات تمويل ولا يجلب أرقاماً من مصادر.',
    taglineAr: 'أفكار فرص لتحقق منها بنفسك',
    whatItDoesAr:
      'رادار الفرص يكتب مسودة قراءة لقطاعات في MENA: أفكار فرص، فجوات محتملة، وأسئلة تتحقق منها بنفسك. لا يتصل بـ Magnitt ولا بأي قاعدة بيانات تمويل، والأرقام التي يذكرها اجتهاد نموذج لغوي يحتاج تحققاً من مصدر.',
    capabilities: [
      'مسودة قراءة لقطاع تختاره',
      'قائمة فرص محتملة وأسئلة تحقق لكل واحدة',
      'مسودة متابعة أسبوعية لأخبار التمويل التي تجمعها أنت',
      'أسئلة لتحليل إعلانات الاستحواذ التي تقرأها',
      'مقارنة مبدئية بين سوقين تختارهما',
      'تنبيه صريح أن الأرقام لم تُتحقق من مصادر',
    ],
    exampleQuestions: [
      'إيه أكبر 5 قطاعات حصلت على تمويل في 2026؟',
      'ابحثلي عن فرصة في AI للسوق السعودي',
      'إيه القطاعات اللي محدش لاحظها لسه؟',
      'حللي جولات seed في فبراير 2026',
    ],
    bestForAr: ['مؤسسون يبحثون عن فكرة', 'VCs ومستثمرون', 'استراتيجيون مؤسسات', 'كتّاب تقارير'],
    relatedExpertSlugs: ['idea-validator', 'success-museum'],
    relatedUseCaseSlugs: ['raise-seed-funding'],
    keywords: ['فرص أعمال', 'market opportunities', 'تمويل MENA', 'investments'],
    category: 'strategy',
  },
  {
    slug: 'mistake-shield',
    agentId: 'mistake-shield',
    nameAr: 'درع الأخطاء',
    roleAr: 'حامي من القرارات الخاطئة',
    emoji: '🛡️',
    metaDescriptionAr:
      'مراجعة قرارك ضد قائمة أخطاء شائعة في الشركات الناشئة، وما قد ينطبق على حالتك من علامات خطر. لا قاعدة بيانات داخلية ولا أرقام شركات.',
    taglineAr: 'قائمة أخطاء شائعة لتراجع قرارك ضدها',
    whatItDoesAr:
      'درع الأخطاء يراجع قرارك ضد قائمة أخطاء شائعة متداولة في الشركات الناشئة، ويكتب لك ما قد ينطبق على حالتك، وعلامات الخطر التي تستحق فحصاً قبل أن تمضي. لا توجد قاعدة بيانات داخلية ولا قصص شركات بأرقامها: ما يكتبه اجتهاد نموذج لغوي يحتاج تحققاً.',
    capabilities: [
      'مراجعة قرارك ضد قائمة أخطاء شائعة عامة',
      'تنبيه من مخاطر في التسعير والتمويل والتوظيف والعقود',
      'قراءة pitch deck واقتراح نقاط قد يراها المستثمر ضعيفة',
      'قراءة شروط Term Sheet وتحديد ما يحتاج محام',
      'كشف افتراضات غير مفحوصة في توقعاتك',
      'قائمة مخاطر مرتبة بأولويتها لتراجعها',
    ],
    exampleQuestions: [
      'أنا حابب أرفع 3 مليون دولار seed، إيه الـ red flags؟',
      'حلّل القرار: التوظيف 5 موظفين قبل MRR',
      'وافقت على 30% equity للـ VC الأول، صح ولا غلط؟',
      'إيه الأخطاء اللي بيعملها founders السوبر markets؟',
    ],
    bestForAr: ['قبل أي قرار كبير', 'قبل توقيع عقود', 'مراجعة عروض المستثمرين', 'تقييم Strategy جديدة'],
    relatedExpertSlugs: ['idea-validator', 'cfo-agent', 'success-museum'],
    relatedUseCaseSlugs: ['raise-seed-funding', 'hire-first-team'],
    keywords: ['أخطاء ستارت أب', 'startup mistakes', 'failure', 'risk management'],
    category: 'strategy',
  },
  {
    slug: 'success-museum',
    agentId: 'success-museum',
    nameAr: 'متحف النجاحات',
    roleAr: 'محلل قصص نجاح',
    emoji: '🏆',
    metaDescriptionAr:
      'مسودة تحليل أنماط تتكرر في قصص شركات ناشئة، وما يمكن تجربته في حالتك. ليست مبنية على قاعدة بيانات ولا على أرقام موثّقة.',
    taglineAr: 'أنماط من قصص نجاح لتراجعها',
    whatItDoesAr:
      'متحف النجاحات يكتب مسودة تحليل لأنماط تتكرر في قصص شركات ناشئة، ويقترح ما يمكن تجربته في حالتك. القصص والأرقام اجتهاد نموذج لغوي وليست من قاعدة بيانات، وتحتاج تحققاً من مصادر أولية قبل الاعتماد عليها.',
    capabilities: [
      'مسودة تحليل أنماط من قصص تذكرها أنت',
      'مقارنة مبدئية بأقرب نظير تعطيه تفاصيله',
      'أسئلة عن القرارات المفصلية في كل مرحلة',
      'أفكار playbooks لتراجعها بنفسك',
      'تنبيه أن القصص والأرقام تحتاج تحققاً من مصادرها',
    ],
    exampleQuestions: [
      'كيف وصل Vezeeta لـ 1 مليون مستخدم؟',
      'إيه القرارات اللي خلت Swvl تنجح في الـ pivot؟',
      'حلّل marketing playbook لـ Halan',
      'إيه أوجه التشابه بين شركتي وMaxAB؟',
    ],
    bestForAr: ['دراسة المنافسين', 'تخطيط مراحل النمو', 'Pitch إلى مستثمرين', 'استلهام استراتيجيات'],
    relatedExpertSlugs: ['idea-validator', 'opportunity-radar', 'mistake-shield'],
    relatedUseCaseSlugs: ['raise-seed-funding', 'expand-to-saudi-uae'],
    keywords: ['قصص نجاح', 'success stories', 'MENA startups', 'case studies'],
    category: 'strategy',
  },
  {
    slug: 'plan-builder',
    agentId: 'plan-builder',
    nameAr: 'باني الخطط',
    roleAr: 'مهندس خطط عمل',
    emoji: '📋',
    metaDescriptionAr:
      'مسودة خطة عمل بالعربية: 30/60/90 أو سنوية، بمهام ومؤشرات. مخرجات نصية تنسخها بنفسك، ولا ربط مباشر بأدوات إدارة المهام.',
    taglineAr: 'مسودة خطة 30/60/90 لتراجعها',
    whatItDoesAr:
      'باني الخطط يكتب مسودة خطة عمل بالعربية: milestones، مهام، مسؤوليات، وتواريخ مقترحة، وخطة 30/60/90 أو سنوية، ويربط كل مهمة بمؤشر تقيسه. المخرجات نص عربي تنسخه إلى أداتك؛ لا يوجد تصدير مباشر إلى Notion أو Asana أو Linear.',
    capabilities: [
      'مسودة خطة 30/60/90 يوم',
      'مسودة خطة سنوية أو لخمس سنوات',
      'تقسيم الأهداف إلى OKRs ومهام',
      'تواريخ ومسؤوليات مقترحة تحتاج مراجعتك',
      'ربط المهام بمؤشرات قياس',
      'نص قابل للنسخ (لا ربط مباشر بأدوات المهام)',
    ],
    exampleQuestions: [
      'ابنيلي خطة 90 يوم لإطلاق MVP',
      'حوّل OKR ده إلى tasks أسبوعية',
      'roadmap لـ 12 شهر لتطبيق فنتك',
      'قسّم goal "وصول 10K مستخدم" إلى مهام',
    ],
    bestForAr: ['قبل بدء مشروع جديد', 'كل ربع سنة', 'بعد جولة تمويل', 'تحويل استراتيجية لتنفيذ'],
    relatedExpertSlugs: ['cfo-agent', 'idea-validator'],
    relatedUseCaseSlugs: ['build-mvp-30-days', 'launch-cloud-restaurant'],
    keywords: ['خطة عمل', 'business plan', 'OKR', 'roadmap'],
    category: 'product',
  },
  {
    slug: 'hr-orchestrator',
    agentId: 'chro-agent',
    nameAr: 'مدير الموارد البشرية',
    roleAr: 'مستشار توظيف وثقافة',
    emoji: '👥',
    metaDescriptionAr:
      'مسودات HR بالعربية: خطة توظيف، أوصاف وظائف، onboarding، وأسئلة تقييم. نطاقات الرواتب تقديرية وتحتاج تحققاً من السوق.',
    taglineAr: 'مسودات HR لتراجعها قبل التوظيف',
    whatItDoesAr:
      'مدير HR يساعدك في مسودات ما يخص الناس: خطة توظيف، أوصاف وظائف، أسئلة مقابلة، onboarding، وأسئلة تقييم. نطاقات الرواتب التي يذكرها تقديرية ولا يقرأ بيانات رواتب حقيقية، فتحتاج تحققاً من السوق ومن عروض فعلية.',
    capabilities: [
      'مسودة hiring plan لـ 12 إلى 24 شهراً',
      'مسودة وصف وظيفي لتراجعها',
      'نطاقات رواتب تقديرية تحتاج تحققاً من السوق',
      'شرح مبادئ vesting لتسأل محاميك عنها',
      'مسودة onboarding 30/60/90 لكل دور',
      'أسئلة تقييم أداء لتراجعها',
    ],
    exampleQuestions: [
      'كم لازم أدفع لـ Senior Backend Engineer في القاهرة 2026؟',
      'ابنيلي hiring plan لشركتي اللي حصلت على seed',
      'اكتب JD لـ Head of Marketing',
      'صمم Equity plan لأول 5 موظفين',
    ],
    bestForAr: ['ستارت أبس بعد جولة seed', 'فرق توسع سريع', 'مؤسسون بدون خلفية HR', 'بناء ثقافة شركة'],
    relatedExpertSlugs: ['legal-guide', 'cfo-agent'],
    relatedUseCaseSlugs: ['hire-first-team'],
    keywords: ['HR', 'توظيف', 'hiring', 'موارد بشرية'],
    category: 'hr',
  },
  {
    slug: 'compliance-officer',
    agentId: 'clo-agent',
    nameAr: 'مسؤول الامتثال',
    roleAr: 'خبير KYC/AML/GDPR',
    emoji: '🔐',
    metaDescriptionAr:
      'مسودات امتثال للقوانين المحلية والدولية: قانون 151 المصري، PDPL السعودي، GDPR، KYC وAML. لا يغني عن مراجعة محامٍ.',
    taglineAr: 'مسودات امتثال تسبق مراجعة المحامي',
    whatItDoesAr:
      'مسؤول الامتثال يكتب مسودات سياسات وقوائم نقاط للقانون 151 المصري، وPDPL السعودي، وDPL الإماراتي، وGDPR عند البيع لأوروبا، ويقترح ما يحتاج مراجعة محامٍ في القطاعات المنظّمة كالفنتك والصحة والتعليم. ليس تدقيقاً ولا شهادة امتثال.',
    capabilities: [
      'قائمة نقاط امتثال محتملة للقانون 151 ليراجعها محام',
      'مسودة سياسة خصوصية وشروط استخدام',
      'قائمة متطلبات GDPR عند العمل مع عملاء أوروبيين',
      'مقارنة مبدئية بين PDPL السعودي وDPL الإماراتي',
      'مسودة إجراءات KYC وAML لمراجعتها',
      'قائمة مستندات يحتاجها ملف التدقيق',
    ],
    exampleQuestions: [
      'هل تطبيقي ممتثل للقانون 151؟',
      'ابنيلي KYC flow لمنصة BNPL',
      'إيه اللي لازم أراجعه لو كنت بأخدم أوروبا (GDPR)؟',
      'راجعلي Privacy Policy ضد PDPL السعودي',
    ],
    bestForAr: ['شركات فنتك', 'منصات healthtech', 'منصات تخدم أوروبا', 'B2B SaaS لمؤسسات'],
    relatedExpertSlugs: ['legal-guide'],
    relatedUseCaseSlugs: ['launch-fintech-app'],
    keywords: ['compliance', 'GDPR', 'قانون 151', 'KYC', 'AML'],
    category: 'legal',
  },
  {
    slug: 'seo-manager',
    agentId: 'seo-manager',
    nameAr: 'مدير الـ SEO',
    roleAr: 'استراتيجي SEO عربي',
    emoji: '🔍',
    metaDescriptionAr:
      'مسودة خطة SEO بالعربية: كلمات مفتاحية مقترحة، خطة محتوى، تحسين on-page، وقائمة تحسينات تقنية. لا يتصل بـ GSC أو GA4 ولا يضمن ترتيباً.',
    taglineAr: 'مسودة خطة SEO لتنفيذها بنفسك',
    whatItDoesAr:
      'مدير SEO يكتب مسودة خطة محتوى وكلمات مفتاحية مقترحة بالعربية، وتوصيات on-page، وقائمة تحسينات تقنية تراجعها بنفسك. لا يتصل بـ Search Console أو GA4، ولا يضمن ترتيباً أو عدد زيارات.',
    capabilities: [
      'أفكار كلمات مفتاحية بالعربية تتحقق منها بأدوات البحث',
      'مسودة خطة محتوى 90 يوم',
      'توصيات on-page لعنوان ووصف وبنية صفحة',
      'قائمة تحسينات تقنية ليراجعها مطور',
      'خطوات ربط GSC وGA4 لتقرأ الأرقام بنفسك',
      'تنبيه أن الترتيب والزيارات ليست مضمونة',
    ],
    exampleQuestions: [
      'إيه أفضل 50 keyword لمتجر إلكتروني للأكل الصحي؟',
      'حلل موقعي تقنياً وقولي عيوب SEO',
      'اقترح content cluster لمنصة edtech',
      'كيف أحصل على backlinks من مواقع عربية موثوقة؟',
    ],
    bestForAr: ['Content sites', 'مدونات شركات', 'تجارة إلكترونية', 'منصات SaaS B2B'],
    relatedExpertSlugs: ['marketing-orchestrator'],
    relatedUseCaseSlugs: ['build-content-marketing'],
    keywords: ['SEO عربي', 'تحسين محركات البحث', 'keyword research'],
    category: 'marketing',
  },
  {
    slug: 'content-creator',
    agentId: 'content-creator',
    nameAr: 'صانع المحتوى',
    roleAr: 'كاتب محتوى احترافي',
    emoji: '✍️',
    metaDescriptionAr:
      'مسودات محتوى بالعربية: مقالات، منشورات، إيميلات، وسكربتات فيديو. تحتاج تحريراً وتحققاً من الحقائق قبل النشر، ولا تنشر إلى حساباتك.',
    taglineAr: 'مسودات محتوى بالعربية لتحريرها',
    whatItDoesAr:
      'صانع المحتوى يكتب مسودات بالعربية: مقالات، منشورات LinkedIn، إيميلات، وسكربتات فيديو، ويلتزم بنبرة تكتبها له. المسودات تحتاج تحريراً وتحققاً من الحقائق، ولا ينشر إلى حساباتك ولا يقرأ تحليلاتها.',
    capabilities: [
      'مسودة مقال بالطول والزاوية التي تطلبها',
      'مسودات منشورات LinkedIn وX بنبرة تختارها',
      'مسودات إيميلات لحملة تكتب أهدافها',
      'سكربتات فيديو لـ YouTube وTikTok',
      'تكييف المسودة بين الفصحى والعامية المصرية أو الخليجية',
      'بدائل عناوين لاختبارها بنفسك',
    ],
    exampleQuestions: [
      'اكتب مقال 2000 كلمة عن تأسيس مطعم سحابي',
      'ابني سلسلة 10 تويتات عن فكرة شركتي',
      'صياغة email سيكونس لـ onboarding مستخدم جديد',
      'اكتب script TikTok 30 ثانية يشرح منتجي',
    ],
    bestForAr: ['Content marketing', 'سوشيال ميديا', 'Email marketing', 'Video content'],
    relatedExpertSlugs: ['marketing-orchestrator', 'seo-manager'],
    relatedUseCaseSlugs: ['build-content-marketing'],
    keywords: ['كتابة محتوى', 'content creation', 'copywriting'],
    category: 'marketing',
  },
];

export function getExpertBySlug(slug: string): Expert | undefined {
  return EXPERTS.find((e) => e.slug === slug);
}

/**
 * Templates and use cases name their assistants with underscores
 * ('plan_builder'); expert pages use hyphens ('plan-builder'), and one is named
 * differently ('compliance' → 'compliance-officer'). Resolve the two here so no
 * page has to show a raw slug to a reader.
 */
export function getExpertForAgentSlug(agentSlug: string): Expert | undefined {
  const dashed = agentSlug.replace(/_/g, '-');
  return getExpertBySlug(dashed) ?? getExpertBySlug(`${dashed}-officer`);
}

export function getAllExpertSlugs(): string[] {
  return EXPERTS.map((e) => e.slug);
}

export function getExpertsByCategory(category: Expert['category']): Expert[] {
  return EXPERTS.filter((e) => e.category === category);
}

export const EXPERT_CATEGORIES: { id: Expert['category']; nameAr: string }[] = [
  { id: 'finance', nameAr: 'المالية' },
  { id: 'legal', nameAr: 'القانون والامتثال' },
  { id: 'marketing', nameAr: 'التسويق' },
  { id: 'product', nameAr: 'المنتج والتخطيط' },
  { id: 'hr', nameAr: 'الموارد البشرية' },
  { id: 'strategy', nameAr: 'الاستراتيجية' },
];
