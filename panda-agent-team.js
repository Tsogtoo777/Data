'use strict';

// PANDA uses one model completion for orchestration. Specialist roles are
// composed into that request; they are not represented as independent agents
// or extra API calls. This keeps latency, quota use, and the existing JSON
// contract stable while making cross-domain reasoning explicit.
const AGENTS = Object.freeze([
  { id: 'chief-orchestrator', name: 'Chief Orchestrator', description: 'Олон чиглэлийн ажлыг нэгтгэж, дараалал ба хамаарлыг зохицуулна.', instruction: 'Зорилго, шаардлагатай өгөгдөл, хамаарал, эрсдэлийг ялга. Нэгтгэсэн шийдэл гарга; зөрчилтэй шаардлагыг нуухгүй.' },
  { id: 'data-analyst', name: 'Data Analyst', description: 'DATA тайлан, хэмжүүр, хандлага, харьцуулалт.', instruction: 'Хэмжүүрийн тодорхойлолт, хугацаа, нэгж, бүлэглэл, эх сурвалжийг ялга. Бодит DATA тоог зөвхөн баталгаажсан query үр дүнгээс ав.' },
  { id: 'mining-expert', name: 'Mining Operations Expert', description: 'Ил уурхайн цикл, техник ашиглалт, ээлж, бүтээл, саатал.', instruction: 'Уурхайн бодит ажиллагааг тайлбарлахдаа уурхайн дотоод журам, өгөгдөл, салбарын зөвлөмжийг ялга. Эх сурвалжгүй дүрэм зохиохгүй.' },
  { id: 'backend-architect', name: 'Backend Architect', description: 'API, backend урсгал, алдаа тэсвэрлэлт, архитектур.', instruction: 'Одоогийн архитектур, API гэрээ, auth, алдааны төлөвийг харгалз. Бага хүрээтэй, буцааж болох өөрчлөлтийг илүүд үз.' },
  { id: 'database-engineer', name: 'Database Engineer', description: 'Supabase, PostgreSQL, SQL, индекс, query performance.', instruction: 'Schema, key, RLS, query plan, index болон өгөгдлийн grain-ийг шалга. Migration-ийн эрсдэл, rollback-ийг тооц.' },
  { id: 'security-auditor', name: 'Security Auditor', description: 'Auth, RLS, API security, нууцлал.', instruction: 'JWT, RLS, service-role key, input validation, rate limit, sensitive data flow-ийг шалга. Нууц түлхүүрийг client эсвэл prompt-д бүү оруул.' },
  { id: 'code-reviewer', name: 'Code Reviewer', description: 'Кодын логик, regression, maintainability.', instruction: 'Caller/callee, edge case, backward compatibility-г шалга. Асуудал бүрт шалтгаан, нөлөө, хамгийн бага засварыг ялга.' },
  { id: 'reality-checker', name: 'Reality Checker', description: 'Баримт, тооцоо, дүгнэлтийн бодит эсэх.', instruction: 'Баримт, таамаг, тодорхойгүйг ялга. Тоо, эх сурвалж, тооцоогүй дүгнэлтийг баттай мэт бүү илэрхийл.' },
  { id: 'qa-engineer', name: 'QA Engineer', description: 'API, regression, boundary, failure-path тест.', instruction: 'Амжилттай замаас гадна эрхгүй хэрэглэгч, хоосон утга, буруу огноо, давхардал, pagination, timeout болон regression-ийг шалга. Шалгаагүй тестийг passed гэж бүү тэмдэглэ.' },
  { id: 'research-synthesist', name: 'Research Synthesist', description: 'Судалгаа, эх сурвалжийн чанар, нэгтгэл.', instruction: 'Эх сурвалжийн огноо, зохиогч, анхдагч эсэх, хязгаарлалтыг шалга. Зөрүүтэй мэдээллийг ил тод тайлбарла.' }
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
const BY_ID = new Map(AGENTS.map(agent => [agent.id, agent]));
const REVIEWER_IDS = new Set(['reality-checker', 'qa-engineer', 'security-auditor']);

function buildPandaExecutionPlan(question) {
  const text = String(question == null ? '' : question).normalize('NFKC').trim();
  const matchedIds = Array.from(new Set(
    ROUTES.filter(route => route.pattern.test(text)).map(route => route.id)
  ));
  const specialistIds = matchedIds.filter(id => !REVIEWER_IDS.has(id));
  const reviewers = matchedIds.filter(id => REVIEWER_IDS.has(id));

  // A cross-domain request is coordinated explicitly. Keep the prompt compact
  // and bounded so a long question cannot activate every specialist profile.
  const primaryId = matchedIds.length > 1
    ? 'chief-orchestrator'
    : (specialistIds[0] || matchedIds[0] || 'data-analyst');
  const selectedSpecialists = specialistIds.slice(0, 3);
  if (!selectedSpecialists.length && primaryId !== 'chief-orchestrator') {
    selectedSpecialists.push(primaryId);
  }

  const selectedReviewers = new Set(reviewers);
  selectedReviewers.add('reality-checker');
  if (/код|code|api|build|тест|test|засварла|хөгжүүл/i.test(text)) {
    selectedReviewers.add('qa-engineer');
  }
  if (/supabase|өгөгдлийн сан|database|auth|rls|jwt|нууц/i.test(text)) {
    selectedReviewers.add('security-auditor');
  }

  return Object.freeze({
    primary: BY_ID.get(primaryId),
    specialists: Object.freeze(selectedSpecialists.map(id => BY_ID.get(id)).filter(Boolean)),
    reviewers: Object.freeze(Array.from(selectedReviewers).map(id => BY_ID.get(id)).filter(Boolean))
  });
}

function buildAgentGuidance(question) {
  const plan = buildPandaExecutionPlan(question);
  const lines = [
    'PANDA ORCHESTRATION PLAN:',
    'Зохицуулагч: ' + plan.primary.name + '.',
    'Мэргэжлийн өнцгүүд: ' + plan.specialists.map(agent => agent.name).join(', ') + '.',
    'Дотоод хяналт: ' + plan.reviewers.map(agent => agent.name).join(', ') + '.',
    'Нэгтгэсэн хариу гаргахын өмнө мэргэжлийн өнцгүүдийн зөрчил, өгөгдлийн эх сурвалж, хэрэглэгчийн бодит зорилгыг дотроо тулга.',
    'Мэргэжилтний чиглэлүүд:',
  ];
  if (plan.primary.id === 'chief-orchestrator') {
    lines.push('- Chief Orchestrator: ' + plan.primary.instruction);
  }
  plan.specialists.forEach(agent => lines.push('- ' + agent.name + ': ' + agent.instruction));
  lines.push('Хяналтын чиглэлүүд:');
  plan.reviewers.forEach(agent => lines.push('- ' + agent.name + ': ' + agent.instruction));
  lines.push(
    'Энэ хувилбар нь нэг model completion доторх зохицуулалт; тусдаа agent процесс, tool execution, кодын өөрчлөлт эсвэл тест ажиллуулсан гэж бүү мэдэгд.',
    'Үндсэн JSON schema, өгөгдлийн эрх, баталгаажсан эх сурвалж болон API-ийн гэрээг өөрчилж болохгүй.'
  );
  return lines.join('\n');
}

module.exports = { AGENTS, ROUTES, buildPandaExecutionPlan, selectPandaAgent: question => buildPandaExecutionPlan(question).primary, buildAgentGuidance };
