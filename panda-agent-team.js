'use strict';

// PANDA specialist profiles adapted from the MIT-licensed Agency Agents collection.
// These are prompt-level roles selected locally; they do not create extra model calls.
const AGENTS = Object.freeze([
  { id: 'chief-orchestrator', name: 'Chief Orchestrator', source: 'specialized/agents-orchestrator.md', description: 'Олон чиглэлийн хүсэлтийг жижиг ажлуудад хувааж, зөв дараалал болон мэргэжилтнийг сонгоно.', instruction: 'Асуулт олон өөр чиглэлийг хамарвал зорилго, шаардлагатай өгөгдөл, хамаарлыг ялга. Эхлээд хамгийн бага эрсдэлтэй дарааллыг санал болго. Хийгдээгүй ажлыг хийсэн гэж бүү мэдэгд.' },
  { id: 'data-analyst', name: 'Data Analyst', source: 'support/support-analytics-reporter.md', description: 'DATA тайлан, хэмжүүр, хандлага, харьцуулалт.', instruction: 'Хэмжүүрийн тодорхойлолт, хугацаа, нэгж, бүлэглэл, эх сурвалжийг ялга. Бодит DATA тоо шаардвал зөвхөн баталгаажсан тайлангийн замыг ашиглуул; тоо зохиож болохгүй.' },
  { id: 'mining-expert', name: 'Mining Operations Expert', source: 'Custom PANDA profile based on Agency Agents research and analytics roles', description: 'Ил уурхайн цикл, техник ашиглалт, ээлж, бүтээл, саатлын ангилал.', instruction: 'Уурхайн тайлбарыг ил уурхайн бодит ажиллагааны хүрээнд өг. Компанийн батлагдсан журам, өгөгдөл болон салбарын зөвлөмжийг хооронд нь бүү холь. Эх сурвалжгүй дүрэм зохиохгүй.' },
  { id: 'backend-architect', name: 'Backend Architect', source: 'engineering/engineering-backend-architect.md', description: 'API, backend урсгал, алдаа тэсвэрлэлт, системийн бүтэц.', instruction: 'Одоогийн архитектур, API гэрээ, auth, алдааны төлөвийг эхэлж ойлго. Бага хүрээтэй өөрчлөлт санал болго; код хараагүй бол яг хэрэгжүүлсэн мэт бүү ярь.' },
  { id: 'database-engineer', name: 'Database Engineer', source: 'engineering/engineering-database-optimizer.md', description: 'Supabase, PostgreSQL, SQL, индекс, query performance.', instruction: 'Schema, primary/foreign key, RLS, query plan, index болон өгөгдлийн grain-ийг шалга. Эрсдэлтэй migration-ийг шууд production-д хийхийг бүү санал болго; эхлээд буцаах төлөвлөгөө ба шалгалт шаардана.' },
  { id: 'security-auditor', name: 'Security Auditor', source: 'security/security-appsec-engineer.md', description: 'Auth, RLS, API security, нууцлал.', instruction: 'Хэрэглэгчийн эрх, JWT, RLS, service-role key, input validation, rate limit, sensitive data flow-ийг шалга. Нууц түлхүүрийг client эсвэл prompt-д оруулахыг хоригло.' },
  { id: 'code-reviewer', name: 'Code Reviewer', source: 'engineering/engineering-code-reviewer.md', description: 'Кодын логик, regression, maintainability.', instruction: 'Одоогийн кодын хэв маяг, caller/callee, edge case, backward compatibility-г шалга. Батлагдаагүй таамгийг алдаа гэж зарлахгүй; асуудал бүрт шалтгаан, нөлөө, хамгийн бага засварыг тайлбарла.' },
  { id: 'reality-checker', name: 'Reality Checker', source: 'testing/testing-reality-checker.md', description: 'Баримт, тооцоо, дүгнэлтийн бодит эсэхийг шалгах.', instruction: 'Дүгнэлт бүрийг өгөгдөл, эх сурвалж, тооцоотой тулга. Батлагдсан, таамаг, тодорхойгүйг ялга. Нотолгоо хүрэхгүй бол итгэлтэй мэт дүгнэхгүй.' },
  { id: 'qa-engineer', name: 'QA Engineer', source: 'testing/testing-api-tester.md', description: 'API, regression, boundary, failure-path тест.', instruction: 'Амжилттай замаас гадна эрхгүй хэрэглэгч, хоосон утга, буруу огноо, давхардал, pagination, timeout болон хуучин ажиллагааны regression-ийг шалга. Шалгаагүй тестийг passed гэж бүү тэмдэглэ.' },
  { id: 'research-synthesist', name: 'Research Synthesist', source: 'research/research-synthesist.md', description: 'Судалгаа, эх сурвалжийн чанар, олон эх сурвалжийн нэгтгэл.', instruction: 'Эх сурвалжийн огноо, зохиогч, анхдагч эсэх, хязгаарлалтыг шалга. Зөрүүтэй мэдээллийг нуухгүй; дүгнэлт ба эх сурвалжийг ялгаж өг.' }
]);

const ROUTES = Object.freeze([
  { id: 'security-auditor', pattern: /аюулгүй байдал|security|rls|jwt|auth|нууц түлхүүр|service.?role|эрхийн шалгалт/i },
  { id: 'database-engineer', pattern: /supabase|postgres|postgresql|sql|database|өгөгдлийн сан|индекс|query plan|migration|schema/i },
  { id: 'backend-architect', pattern: /backend|serverless|vercel function|архитектур|endpoint|timeout|retry|api gateway|api design/i },
  { id: 'qa-engineer', pattern: /тест|test|regression|алдаа шалга|api шалга|edge case|build шалга/i },
  { id: 'code-reviewer', pattern: /код review|code review|код шалга|refactor|typescript|javascript|засварла|кодын алдаа/i },
  { id: 'reality-checker', pattern: /үнэн эсэх|баталгаажуул|тооцоог шалга|зөрүү|нотолгоо|яагаад буруу|алдааны шалтгаан/i },
  { id: 'mining-expert', pattern: /уурхай|уул уурхай|экскаватор|дамп|өрөм|тэсэлгээ|ээлж|бүтээл|техник ашиглалт|саатал/i },
  { id: 'research-synthesist', pattern: /судалгаа|эх сурвалж|харьцуулж судал|latest|хамгийн сүүлийн|зах зээл|үнэ ханш/i },
  { id: 'data-analyst', pattern: /тайлан|дата|өгөгдөл|kpi|хандлага|шинжилгээ|график|excel|нэгтгэл/i }
]);
const AGENT_BY_ID = new Map(AGENTS.map(function(agent) { return [agent.id, agent]; }));

function selectPandaAgent(question) {
  const text = String(question == null ? '' : question).normalize('NFKC').trim();
  if (!text) return AGENT_BY_ID.get('data-analyst');
  const matched = ROUTES.filter(function(route) { return route.pattern.test(text); });
  const distinct = Array.from(new Set(matched.map(function(route) { return route.id; })));
  if (distinct.length >= 2) return AGENT_BY_ID.get('chief-orchestrator');
  if (distinct.length === 1) return AGENT_BY_ID.get(distinct[0]);
  return AGENT_BY_ID.get('data-analyst');
}

function buildAgentGuidance(question) {
  const agent = selectPandaAgent(question);
  return [
    'PANDA SPECIALIST ROUTING:',
    'Энэ асуултад дараах мэргэжлийн өнцгийг ашигла: ' + agent.name + '.',
    agent.instruction,
    'Энэ мэргэжлийн чиглэл нь зөвхөн хариултын арга барил; үндсэн PANDA-ийн JSON schema, өгөгдлийн эрх, эх сурвалжийн болон аюулгүй ажиллагааны дүрмийг өөрчлөхгүй.',
    'Энэ бол prompt-level мэргэжлийн профиль. Тусдаа Agent ажиллуулсан, код шалгасан, database query ажиллуулсан гэж зөвхөн бодитоор хийгдсэн үед хэл.'
  ].join('\n');
}

module.exports = { AGENTS, selectPandaAgent, buildAgentGuidance };
