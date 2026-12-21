'use strict';

const SOURCES = Object.freeze({
  pennState: Object.freeze({
    title: 'Penn State — Introduction to the Cycle of Operations',
    url: 'https://courses.ems.psu.edu/mng230/node/537',
    publisher: 'Penn State College of Earth and Mineral Sciences',
    published: null,
    note: 'Уул уурхайн үйлдвэрлэлийн үндсэн цикл, хатуу ба зөөлөн материалын ялгааг тайлбарласан сургалтын эх сурвалж.'
  }),
  gmgTime: Object.freeze({
    title: 'GMG — Standardized Time Classification Framework for Mobile Equipment in Surface Mining',
    url: 'https://gmggroup.org/wp-content/uploads/2024/07/20200713_Time_Classification_Framework-GMG-DAU-v01-r01-1.pdf',
    publisher: 'Global Mining Guidelines Group',
    published: '2020-08-31',
    note: 'Ил уурхайн хөдөлгөөнт техникийн цагийн ангилал, Time Usage Model болон KPI-ийн зөвлөмж. Хуульчилсан стандарт биш; засварын нарийвчилсан ажлын бүртгэлийг хамрахгүй.'
  }),
  gmgBenchmark: Object.freeze({
    title: 'GMG — Benchmarking Fleet Utilization and Productivity',
    url: 'https://gmggroup.org/benchmarking-fleet-utilization-and-productivity/',
    publisher: 'Global Mining Guidelines Group',
    published: '2024-07-10',
    note: 'Техникийн ашиглалт, бэлэн байдал, саатал болон бүтээмжийг ижил тодорхойлолтоор харьцуулах тухай.'
  }),
  caterpillarFleet: Object.freeze({
    title: 'Cat MineStar Fleet — Surface Mining',
    url: 'https://www.cat.com/en_US/by-industry/mining/surface-mining/surface-technology/fleet.html',
    publisher: 'Caterpillar',
    published: null,
    note: 'Үйлдвэрлэгчийн бүтээгдэхүүний тайлбар; мөчлөгийн хугацаа, даац, материалын урсгал, техник хуваарилалт болон хүлээлтийг хянах боломжийг тайлбарладаг.'
  }),
  haulageStudy: Object.freeze({
    title: 'A novel integrated KPI for evaluating open-pit mine haulage systems (2025)',
    url: 'https://doi.org/10.1016/j.asej.2025.103589',
    publisher: 'Ain Shams Engineering Journal',
    published: '2025-10',
    note: 'Өмнөд Солонгосын шохойн чулууны нэг ил уурхайн кейс судалгаа. Бүртгэлийн талбар, өгөгдөл тулгалтын жишээ болохоос бүх уурхайд шууд мөрдөх загвар биш.'
  })
});

const TOPICS = Object.freeze({
  openPitCycle: {
    heading: '1. Ил уурхайн олборлолтын үндсэн цикл',
    keywords: ['ил уурхай', 'олборлолтын цикл', 'өрөмдлөг', 'тэсэлгээ', 'олборлолт', 'drill blast load haul', 'open pit', 'open-pit'],
    answer: [
      'Хатуу чулуулгийн уламжлалт олборлолтод өрөмдлөг → тэсэлгээ → малталт/ачилт → тээвэр гэсэн үндсэн цикл хэрэглэгддэг. Өрөмдлөг нь тэсрэх бодис байрлуулах цооног гаргаж, тэсэлгээ нь чулуулгийг ачихад тохиромжтой хэмжээнд бутална.',
      'Зөөлөн материалд тэсэлгээгүйгээр шууд ухаж болох тул ухалт/экскаваци → ачилт → тээвэр гэсэн цикл хэрэглэж болно. Яг ямар дараалал, тоног төхөөрөмж хэрэглэх нь чулуулгийн шинж, уурхайн төлөвлөлт, батлагдсан технологийн картаас хамаарна.'
    ].join('\n\n'),
    sourceKeys: ['pennState']
  },
  shiftRecords: {
    heading: '2. Ээлжийн бүртгэлийг яаж хөтлөх вэ?',
    keywords: ['ээлжийн бүртгэл', 'ээлжийн тайлан', 'ээлж хүлээлц', 'ээлжийн мэдээ', 'өдрийн мэдээ', 'шөнийн мэдээ', 'бүртгэл хөтл', 'уурхайн бүртгэл', 'shift report', 'shift log'],
    answer: [
      'Ээлжийн тайлан нь тухайн ээлжийн нэгдсэн дүн, харин өдөр тутмын бүртгэл нь тэр дүнг үүсгэсэн бодит ажилбарын мөрүүд байна. Зөвхөн ээлжийн нийт тонн эсвэл нийт метрийг бичихээс илүү, дүнг үүсгэсэн рейс, цагийн ажилбар, өрмийн мөрийг тусад нь хадгалбал буцааж шалгах боломжтой.',
      'PANDA-ийн санал болгох үндсэн талбарууд: ажлын огноо ба ээлж; эхлэх/дуусах цаг; техник болон операторын бүртгэлийн ID; блок/түвшин/мөргөцөг эсвэл ачих, буулгах цэг; материал ба ажлын төрөл; бодит хэмжээ ба хэмжих нэгж; төлөв/саатлын шалтгаан; мэдээллийн эх сурвалж болон бүртгэсэн хэрэглэгч.',
      'Ээлж дуусахад дэлгэрэнгүй мөрүүдээс нийт бүтээлийг дахин тооцож, төлөвийн хугацааны нийлбэрийг ээлжийн хугацаатай тулгана. Зөрүү, давхардал, хугацааны завсар, нэгж холилдолтыг шалгана. Дараагийн ээлжид шилжүүлэх асуудал, засварын нээлттэй ажил, аюулгүй ажиллагааны анхааруулгыг хүлээлцэх тэмдэглэлд үлдээнэ.',
      'Энэ бол эх сурвалжууд болон өгөгдлийн бүрэн бүтэн байдлын зарчимд тулгуурласан системийн зөвлөмж; хууль, компанийн батлагдсан маягт, уурхайн дотоод журмыг орлохгүй.'
    ].join('\n\n'),
    sourceKeys: ['haulageStudy', 'caterpillarFleet']
  },
  haulageCycle: {
    heading: '3. Автосамосвалын тээврийн цикл ба бүртгэл',
    keywords: ['дампын цикл', 'тээврийн цикл', 'рейсийн бүртгэл', 'рейс бүртгэл', 'автосамосвал', 'haulage', 'haul cycle', 'ачилтын хүлээлт', 'буулгалтын хүлээлт'],
    answer: [
      'Нэг тээврийн циклд хоосон явах, ачилтын цэгт байрлах/хүлээх, ачуулах, ачаатай явах, буулгах, дараагийн ачилт руу буцах үе шатуудыг бүртгэж болно. Зарим уурхайд дараалал болон нэршил өөр байдаг тул тухайн уурхайн диспетчерийн системтэй тааруулах шаардлагатай.',
      'Найдвартай рейсийн мөрөнд огноо, ээлж, самосвалын ID, ачигч/экскаваторын ID, операторууд, ачих ба буулгах цэг, материал, бодит даац/хэмжээ ба нэгж, зай, боломжтой бол үе шат бүрийн timestamp, саатлын шалтгаан орно.',
      'Cat MineStar Fleet нь цикл хугацаа, payload, материалын урсгал болон ачааны машины хүлээлтийг бодит цагт харах боломжийг үйлдвэрлэгчийн бүтээгдэхүүний тайлбартаа дурдсан. 2025 оны нэг кейс судалгаанд ажлын захиалга, ажлын журнал, тээврийн удирдлагын систем болон хугацааны ажиглалтыг тулгаж ашигласан.'
    ].join('\n\n'),
    sourceKeys: ['caterpillarFleet', 'haulageStudy']
  },
  timeUsage: {
    heading: '4. Техникийн цагийн ангилал ба KPI',
    keywords: ['цаг ашиглалт', 'цагийн ангилал', 'time usage', 'availability', 'utilization', 'бэлэн байдал', 'ашиглалтын хувь', 'ажилласан цагийн ангилал', 'техникийн kpi', 'kpi томьёо'],
    answer: [
      'GMG-ийн ил уурхайн хөдөлгөөнт техникийн Time Usage Model нь нийт хугацааг дараах уялдаатай ангиллаар авч үздэг:',
      '• Calendar Time (CT) — календарийн нийт хугацаа.\n• Scheduled Time (ST) — ажилд хуваарилсан хугацаа; ST = CT − Unscheduled Time (UT).\n• Downtime (DT) — техник ажиллах шаардлагатай боловч зориулалтын үүргээ гүйцэтгэх боломжгүй хугацаа.\n• Available Time (AT) — ажилд шаардлагатай бөгөөд ажиллах техникийн нөхцөлтэй хугацаа; AT = ST − DT.\n• Standby (SB) — бэлэн боловч ажиллаагүй хугацаа.\n• Operating Time (OT) — удирдлага дор ажиллах боломжтой/ажиллуулсан хугацаа; OT = AT − SB.\n• Operating Delay (OD) — ажиллагааны явцын түр саатал.\n• Working Time (WT) — WT = OT − OD.\n• Non-Productive Time (NP) — үйлдвэрлэлд шууд нэмэргүй ч аюулгүй, үр ашигтай ажиллагаанд шаардлагатай ажил.\n• Productive Time (PT) — үйлдвэрлэлд шууд хувь нэмэр оруулах хугацаа; PT = WT − NP.',
      'Түгээмэл KPI-ийн томьёо:\n• Physical Availability = AT / ST × 100%.\n• Mechanical Availability = OT / (OT + DT) × 100%.\n• Asset Utilization = OT / CT × 100%.\n• Operating Utilization = OT / ST × 100%.\n• Effective Utilization = WT / ST × 100%.\n• Operating Efficiency = WT / OT × 100%.\n• Production Effectiveness = PT / OT × 100%.',
      'Эдгээр KPI-ийн хуваарь, хүртвэр нь өөр тул “ашиглалт” гэдэг ганц нэрээр хооронд нь орлуулж болохгүй. KPI харьцуулахын өмнө хугацааны ангилал, тайлант хүрээ, хассан цагийн дүрэм ижил эсэхийг шалгана. Хуваарь 0 бол хувь тооцохгүй, тодорхойгүй гэж үзнэ.',
      'Чухал хязгаарлалт: GMG-ийн энэ Time Usage Model нь үйл ажиллагааны цаг ба саатлыг ангилах зөвлөмж. Нарийвчилсан засварын ажил, эвдрэлийн шалтгаан, сэлбэг, хөдөлмөрийн цагийг бүрэн орлохгүй; ийм мэдээллийг CMMS эсвэл Work Order/засварын журналд тусад нь хөтлөх нь зөв.'
    ].join('\n\n'),
    sourceKeys: ['gmgTime', 'gmgBenchmark']
  }
});

function normalizeQuestion(question) {
  return String(question == null ? '' : question)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function isKnowledgeQuestion(question) {
  return /(?:яаж|хэрхэн|гэж юу|юу вэ|юу гэсэн|тайлбар|зарчим|аргачлал|стандарт|ангил|тооц|хөтл|бүртгэл|систем|kpi|availability|utilization)/u.test(question);
}

function looksLikeLiveDataRequest(question) {
  const hasDate = /(?:20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}|\b(?:өнөөдөр|өчигдөр|уржигдар|энэ сарын|өмнөх сарын|сүүлийн \d+ хоног))/.test(question);
  const asksForActual = /(?:бодит|нийт|хэдэн|харуул|үзүүл|тайлан|бүтээл|мэдээг|мэдээгээ)/u.test(question);
  return hasDate && asksForActual;
}

function answerMiningKnowledgeQuestion(question) {
  const q = normalizeQuestion(question);
  if (!q || !isKnowledgeQuestion(q) || looksLikeLiveDataRequest(q)) return null;

  const broadMiningSystem = /(?:уул уурхай(?:н)? систем|уурхайн систем|ил уурхайн систем|уул уурхайн бүртгэл|ил уурхайн бүртгэл)/u.test(q);
  const selected = [];
  if (broadMiningSystem) {
    selected.push('openPitCycle', 'shiftRecords', 'haulageCycle', 'timeUsage');
  } else {
    for (const [key, topic] of Object.entries(TOPICS)) {
      if (topic.keywords.some(keyword => q.includes(keyword))) selected.push(key);
    }
  }
  if (!selected.length) return null;

  const sections = selected.map(key => {
    const topic = TOPICS[key];
    return topic.heading + '\n' + topic.answer;
  });
  const sourceKeys = Array.from(new Set(selected.flatMap(key => TOPICS[key].sourceKeys)));
  const sources = sourceKeys.map(key => SOURCES[key]).filter(Boolean).map(source => ({
    title: source.title,
    url: source.url,
    publisher: source.publisher,
    published: source.published,
    note: source.note
  }));

  return {
    answer: sections.join('\n\n'),
    sources,
    topics: selected,
    knowledge_version: '2026-12-21'
  };
}

module.exports = {
  answerMiningKnowledgeQuestion,
  normalizeQuestion,
  isKnowledgeQuestion,
  looksLikeLiveDataRequest
};
