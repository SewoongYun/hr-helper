(function () {
  'use strict';

  // 자동 점검(?test&offline)에서는 실제 서버에 연결하지 않는다
  const SCRIPT_URL = new URLSearchParams(location.search).has('offline') ? '' : ((window.HR_CONFIG || {}).scriptUrl || '').trim();
  const MONTHS = ['준비', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '1', '2'];
  const VIEWS = ['month', 'year', 'grade', 'susi', 'self', 'conv', 'subj', 'forms', 'res', 'admin'];
  const CAT_COLORS = {
    '상담': '#3b6fd8', '생기부': '#8b5cd6', '수능·모의고사': '#e07a1f', '수시': '#1f9a6e', '정시': '#1a86a8',
    '면접': '#d24f7b', '출결': '#6c5ce7', '학급운영': '#7d8590', '학부모': '#c99212', '행정': '#5f6672',
    '학사': '#6a9a1f', '연수': '#1599b0', '안내': '#b05cc7',
  };
  // 연간 흐름표에 줄로 보여줄 분류
  const FLOW_CATS = ['상담', '생기부', '수능·모의고사', '수시', '면접', '정시', '출결', '학급운영', '학부모', '행정'];
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  const CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="M5.5 12.5l4 4L18.5 8"/></svg>';
  const AUTO_REFRESH_MS = 2 * 60 * 1000; // 다른 창에서 돌아왔을 때 이보다 오래됐으면 다시 불러온다

  // 2022 개정 교육과정 선택 과목 (권장과목 확인에서 고르는 목록)
  const SUBJECTS = [
    ['수학', ['대수', '미적분Ⅰ', '확률과 통계', '미적분Ⅱ', '기하', '경제 수학', '인공지능 수학', '직무 수학', '수학과 문화', '실용 통계', '수학과제 탐구']],
    ['과학', ['물리학', '화학', '생명과학', '지구과학', '역학과 에너지', '전자기와 양자', '물질과 에너지', '화학 반응의 세계', '세포와 물질대사', '생물의 유전', '지구시스템과학', '행성우주과학', '과학의 역사와 문화', '기후변화와 환경생태', '융합과학 탐구']],
    ['정보·기술·가정', ['정보', '인공지능 기초', '데이터 과학', '기술·가정', '생활과학 탐구']],
    ['사회', ['한국사', '세계시민과 지리', '세계사', '사회와 문화', '현대사회와 윤리', '한국지리 탐구', '도시의 미래 탐구', '동아시아 역사 기행', '정치', '법과 사회', '경제', '윤리와 사상', '인문학과 윤리', '국제 관계의 이해', '여행지리', '사회문제 탐구', '금융과 경제생활', '윤리문제 탐구', '기후변화와 지속가능한 세계']],
    ['국어·영어', ['화법과 언어', '독서와 작문', '문학', '주제 탐구 독서', '문학과 영상', '독서 토론과 글쓰기', '매체 의사소통', '영어Ⅰ', '영어Ⅱ', '영어 독해와 작문', '영미 문학 읽기', '영어 발표와 토론', '심화 영어', '실생활 영어 회화', '미디어 영어', '세계 문화와 영어']],
    ['체육·예술', ['체육1', '체육2', '운동과 건강', '스포츠 문화', '스포츠 과학', '스포츠 생활1', '미술', '미술 창작', '미술 감상과 비평']],
    ['제2외국어·한문', ['한문', '한문 고전 읽기', '중국어', '중국어 회화', '심화 중국어', '일본어', '일본어 회화', '심화 일본어', '독일어', '독일어 회화', '심화 독일어', '프랑스어', '프랑스어 회화', '심화 프랑스어']],
    ['교양', ['진로와 직업', '인간과 철학', '논리와 사고', '인간과 심리', '교육의 이해', '보건', '생태와 환경', '논술']],
  ];
  // 과목 이름(띄어쓰기 무시) → 표준 이름
  const SUBJECT_KEY = new Map();
  SUBJECTS.forEach(([, list]) => list.forEach((s) => SUBJECT_KEY.set(squash(s), s)));
  // 자료집마다 다르게 적은 이름 중 같은 과목이 분명한 것만 맞춘다. '미적분'처럼 뜻이 둘인 이름은 넣지 않는다
  const ALIAS = {
    '물리': '물리학', '세포와물질대사': '세포와 물질대사', '생물과유전': '생물의 유전', '체육(1)': '체육1', '체육(2)': '체육2',
    // 4차 엑셀의 오타·다른 표기
    '사화와문화': '사회와 문화', '프랑스회화': '프랑스어 회화',
  };
  Object.keys(ALIAS).forEach((k) => SUBJECT_KEY.set(squash(k), ALIAS[k]));
  // recommend.js 한 줄: [권역, 지역, 대학, 계열·단과대, 모집단위, 핵심, 권장, 반영, 비고, 엑셀 행, 자동 판정 조건, 확인 필요 사유]
  const REC_FIELDS = ['region', 'area', 'univ', 'group', 'unit', 'core', 'rec', 'all', 'note', 'row', 'rule', 'review'];
  // 자료 도우미(채팅). provider: 서버에 AI 키가 있으면 'gemini' 또는 'claude'
  //  history: AI에 보내도 되는 대화만 담는다(개인정보로 보여 막은 질문과 그 답은 넣지 않는다). 화면의 대화는 채팅창에만 남는다
  //  ai: 서버가 알려 준 AI 상태(키 설정됨·실제 연결 확인됨·마지막 성공 시각·하루 요청 횟수). 키 값은 받지 않는다
  // turn: 이번 질문의 결과(AI 성공·실패·바로 답). lastSet: 바로 앞 답의 항목('그중 …' 이어지는 질문용)
  const chat = { provider: '', ai: null, useAi: true, busy: false, history: [], turn: null, lastSet: null };
  // 개인정보로 보이는 글(Code.gs의 PERSONAL_RE와 같게 유지). 숫자 모양과 메일 주소만 잡고, 이름은 잡지 못한다
  const PERSONAL_RE = /\d{6}\s*-\s*\d{7}|\d{2,3}\s*-\s*\d{3,4}\s*-\s*\d{4}|\d{5,}|\d{1,2}\s*반\s*\d{1,2}\s*번|[\w.+-]+@[\w-]+\.[\w.-]+/;
  // 꼼꼼히 생각해야 하는 질문(Code.gs의 CHAT_COMPLEX와 같게 유지). 기다림 안내 시간만 바꾼다
  const CHAT_COMPLEX = /비교|차이|다른 ?점|공통|조건|가능|불가|안 ?되|안 ?들|되는 ?(곳|대학)|어떤 대학|추천|분석|왜|이유|전략|vs/i;
  // 질문 낱말 끝의 조사·어미를 떼어 찾는다 (Code.gs의 CHAT_TAIL과 같게 유지)
  const CHAT_TAIL = /(에서는|에서|으로는|으로|까지|부터|이랑|하고|이나|인가요|있나요|할까요|해야|해요|나요|가요|은|는|이|가|을|를|에|의|도|로|와|과|만|요)$/;
  // 데이터에서 {이름}으로 부르는 과목 묶음
  const SUBJECT_SETS = {
    '과학진로선택': ['역학과 에너지', '전자기와 양자', '물질과 에너지', '화학 반응의 세계', '세포와 물질대사', '생물의 유전', '지구시스템과학', '행성우주과학'],
  };

  // ───────── 저장소: 학교·학년도·연결 대상마다 따로 저장한다

  function safeStorage(kind) {
    try { const s = window[kind]; const k = '__hr_test'; s.setItem(k, '1'); s.removeItem(k); return s; } catch (e) { return null; }
  }
  const LS = safeStorage('localStorage');
  const SS = safeStorage('sessionStorage');
  function sget(s, key, fallback) {
    if (!s) return fallback;
    try { const v = s.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  }
  function sset(s, key, value) { if (s) try { s.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 불가 환경 */ } }
  function sdel(s, key) { if (s) try { s.removeItem(key); } catch (e) { /* 무시 */ } }

  // 짧은 고정 해시(저장 키와 캘린더 UID에 쓴다. 보안 용도가 아님)
  function hash(s) {
    let h = 5381;
    for (const ch of String(s)) h = ((h << 5) + h + ch.codePointAt(0)) >>> 0;
    return h.toString(36);
  }
  const BACKEND = SCRIPT_URL ? `sheet-${hash(SCRIPT_URL)}` : 'local';
  const CODE_KEY = `hr:v1:code:${BACKEND}`;
  // 14차: 반 코드 { 반: 코드 }. 학년 코드처럼 기본은 이 탭에만, '이 기기에 기억하기'를 고르면 브라우저에도 둔다
  const CLS_CODE_KEY = `hr:v1:clscode:${BACKEND}`;
  function clsCodeOf(cls) { return (sget(SS, CLS_CODE_KEY, null) || sget(LS, CLS_CODE_KEY, {}) || {})[cls] || ''; }
  function setClsCode(cls, code) {
    const m = Object.assign({}, sget(LS, CLS_CODE_KEY, {}), sget(SS, CLS_CODE_KEY, {}));
    if (code) m[cls] = code; else delete m[cls];
    sset(SS, CLS_CODE_KEY, m);
  }
  function scope(kind, backend) {
    const s = state.data.settings;
    return `hr:v1:${s.school || '학교'}|${s.year}|${backend || 'local'}:${kind}`;
  }
  function yearKey(kind) { const s = state.data.settings; return `hr:v1:${s.school || '학교'}|${s.year}:${kind}`; }

  // 2차까지 쓰던 고정 키(hr.progress, hr.cls)를 2027학년도 송우고 '이 기기' 공간으로 복사한다. 원래 키는 지우지 않는다
  function migrateLegacy() {
    if (!LS || sget(LS, 'hr:v1:migrated', false)) return;
    const seed = (window.SEED || {}).settings || {};
    const base = `hr:v1:${seed.school || '학교'}|${seed.year || '2027'}`;
    const old = sget(LS, 'hr.progress', null);
    if (old && typeof old === 'object') {
      const target = sget(LS, `${base}|local:progress`, {});
      Object.keys(old).forEach((cls) => {
        target[cls] = target[cls] || {};
        Object.keys(old[cls] || {}).forEach((k) => { if (!target[cls][k]) target[cls][k] = Object.assign({ from: '2차 버전' }, old[cls][k]); });
      });
      sset(LS, `${base}|local:progress`, target);
    }
    const oldCls = sget(LS, 'hr.cls', '');
    if (oldCls && !sget(LS, `${base}:cls`, '')) sset(LS, `${base}:cls`, oldCls);
    sset(LS, 'hr:v1:migrated', true);
  }

  const state = {
    data: normalize(window.SEED || {}),
    recommend: seedRecommend(),
    recommendSource: 'seed',
    source: 'seed',          // seed | sheet | error
    fetchedAt: null,
    cls: '',
    code: '',
    remember: false,
    live: false,             // 학년 코드 확인 후 체크를 시트와 공유하는 중
    progress: {},            // { 반: { 업무키: {done, memo, at, srv} } }  srv = 시트에 저장된 수정 시각
    saving: new Set(),
    queues: {},
    view: viewFromHash() || sget(LS, 'hr.view', 'month'),
    month: null,
    filter: 'all',
    open: new Set(),
    forms: null,
    formsMine: true,
    gradeMonth: null,
    resQuery: '',
    conv: { dir: '9to5', value: '2.8', bulk: '', col: -1, result: null },
    subj: { picked: new Set(), query: '', region: '', univ: '', sort: 'source', limit: 40, mode: 'rec' },
    // 교직이수 개설 학과: 학년 코드 확인 뒤 시트에서만 받는다(원문 재배포 금지 자료라 사이트 파일에 넣지 않음)
    kyojik: [],
    kj: { query: '', area: '' },
    // 우리 반 수시 진행(13차). steps = { 반: { 번호: { 단계키: {state, at, srv} } } }, server: 시트에 저장 가능(true)·서버가 12차 이하(false)·확인 전(null)
    // 14차: roster = { 반: [{no, name}] } 시트 연명부(반 코드가 맞을 때만 받음)
    susi: { steps: {}, server: null, saving: new Set(), open: '', editRoster: false, roster: {} },
    // 14차: 반 코드 확인 결과 { 반: {set, valid} } (set: 시트에 반 코드가 정해져 있음, valid: 넣은 코드가 맞음)
    clsAuth: {},
    // 14차 생기부 자체점검: rows = { 반: { 시점: { 항목: {state, at, srv} } } }, server: 시트 저장 가능 여부
    self: { point: 'susi', rows: {}, server: null, saving: new Set() },
    // 14차 관리자: code(이 탭에만 보관), valid(서버 확인), kind(tasks·events·months), month(업무 월), edit(고치는 항목 키 또는 '__new')
    admin: { code: '', valid: false, checked: false, busy: false, kind: 'tasks', month: '3', edit: '' },
  };
  if (!VIEWS.includes(state.view)) state.view = 'month';
  migrateLegacy();
  loadLocalState();
  const today = readToday();
  state.month = monthOfDate(today);
  state.gradeMonth = state.month;

  function loadLocalState() {
    state.cls = sget(LS, yearKey('cls'), '');
    state.remember = !!sget(LS, CODE_KEY, '');
    state.code = sget(SS, CODE_KEY, '') || sget(LS, CODE_KEY, '');
    if (!state.live) state.progress = sget(LS, scope('progress'), {});
    if (!state.live) state.susi.steps = sget(LS, scope('susi-steps'), {});
    if (!state.live) state.self.rows = sget(LS, scope('selfcheck'), {});
  }

  const $ = (sel) => document.querySelector(sel);
  const views = {};
  VIEWS.forEach((v) => { views[v] = document.getElementById(`view-${v}`); });

  // ───────── 데이터 정리

  function normalize(raw) {
    const s = raw.settings || {};
    const classes = Array.isArray(s.classes) ? s.classes : String(s.classes || '').split(',');
    const tasks = (raw.tasks || []).map((t) => ({
      id: str(t.id), month: monthKey(t.month), cat: str(t.cat) || '기타', when: str(t.when),
      title: str(t.title), detail: str(t.detail), due: toISO(t.due), star: truthy(t.star),
      links: str(t.links).split(/[,\s]+/).filter(Boolean), note: str(t.note),
    })).filter((t) => t.id && t.title);
    return {
      settings: {
        year: str(s.year) || '2027',
        admissionYear: str(s.admissionYear) || String(Number(str(s.year) || 2027) + 1),
        school: str(s.school),
        classes: classes.map(str).filter(Boolean),
      },
      months: (raw.months || []).map((m) => ({ month: monthKey(m.month), title: str(m.title), focus: str(m.focus) })),
      tasks,
      events: (raw.events || []).map((e) => ({
        id: str(e.id), date: toISO(e.date), end: toISO(e.end), time: toTime(e.time), title: str(e.title), type: str(e.type),
        star: truthy(e.star), note: str(e.note),
      })).filter((e) => e.date && e.title).sort((a, b) => a.date.localeCompare(b.date)),
      resources: (raw.resources || []).map((r) => ({
        id: str(r.id), name: str(r.name), cat: str(r.cat) || '기타', url: safeUrl(r.url), desc: str(r.desc), locked: r.locked === true,
      })).filter((r) => r.id && r.name),
    };
  }
  function seedRecommend() {
    return (window.RECOMMEND || []).map((r) => normRec(Object.fromEntries(REC_FIELDS.map((k, i) => [k, r[i]]))));
  }
  function normRec(r) {
    const out = {
      region: str(r.region), area: str(r.area), univ: str(r.univ), group: str(r.group), unit: str(r.unit),
      core: str(r.core), rec: str(r.rec), all: str(r.all),
      note: str(r.note), row: str(r.row), page: str(r.page), rule: str(r.rule), review: str(r.review),
      // 근거 관리 칸(7차). 시트에 칸이 없거나 비어 있으면 '미확인'으로 보인다
      appYear: str(r.appYear), track: str(r.track), srcUrl: safeUrl(r.srcUrl), srcPage: str(r.srcPage), checkedAt: str(r.checkedAt), verify: str(r.verify),
    };
    out.parsed = { core: parseReq(out.core), rec: parseReq(out.rec), all: parseReq(out.all), rule: parseReq(out.rule) };
    // 비고 조건(rule)은 권장과목이 있으면 권장 쪽, 없으면 핵심 쪽 조건으로 본다
    out.ruleTier = out.rec ? 'rec' : 'core';
    applyNoteCount(out);
    // 검색은 대학·계열·모집단위 이름만 본다 ('화학'을 찾으면 화학 과목이 들어간 학과가 아니라 화학과가 나오게)
    out.hay = squash(`${out.univ} ${out.group} ${out.unit}`).toLowerCase();
    return out;
  }
  // 비고의 과목 수 조건.
  //  "*A, B, C: 2과목 이상" / "-A, B 중 1과목 이상"이고 A, B, C가 모두 과목 칸에 그대로 나열돼 있으면 그 과목들을 묶음 조건으로 바꿔 판정한다.
  //  그 밖의 과목 수 조건(자동 판정 조건이 따로 없는 줄)은 '추가 확인' 항목으로 남겨 '모두 충족'으로 보이지 않게 한다
  function applyNoteCount(out) {
    if (out.rule) return;
    let rest = out.note;
    const m = out.note.match(/(?:^|[/\s])[*-]\s*([^:*/-]+?)\s*(?::|중)\s*(\d)\s*과목\s*이상/);
    if (m) {
      const names = splitTop(m[1]).map((s) => SUBJECT_KEY.get(squash(s)));
      const need = Number(m[2]);
      const tier = ['all', 'core', 'rec'].find((k) => names.every((n) => n && out.parsed[k].some((it) => it.type === 'sub' && it.name === n)));
      if (names.length && tier && need <= names.length) {
        const kept = out.parsed[tier].filter((it) => !(it.type === 'sub' && names.includes(it.name)));
        kept.push({ type: 'group', names: [...new Set(names)], need, label: `(${names.join(', ')} 중 ${need}과목)`, fromNote: true });
        out.parsed[tier] = kept;
        rest = out.note.replace(m[0], ' ');
      }
    }
    // 비고에 남은 다른 과목 수 조건이 있으면(예: "-수학: 과목 위계를 고려하여 3과목 이상") 추가 확인으로 둔다
    if (/\d\s*과목\s*이상|중\s*\d\s*과목/.test(rest)) {
      out.parsed.rule = [{ type: 'text', text: '비고의 과목 수 조건', reason: '비고에 과목 수 조건이 있어 자동 판정하지 않음 · 비고를 확인하세요' }];
    }
  }
  // 화면에 보일 출처 위치: 4차 엑셀은 행 번호, 3차 자료집 탭은 쪽수
  function recRef(r) { return r.row ? `엑셀 ${r.row}행` : r.page ? `자료집 ${r.page}쪽` : ''; }
  // 근거 한 줄: 적용 학년도·전형·출처·원문 쪽수·확인일·검증 상태. 없는 값은 지어내지 않고 '미확인'.
  // 기본 자료(recommend.js)는 엑셀 제목의 '2028학년도'만 알 수 있고, 검증 상태는 기준 자료 안내(검증 대기)를 따른다
  function recProvenance(r) {
    const meta = window.RECOMMEND_META || {};
    const fromSeed = state.recommendSource !== 'sheet';
    const v = (x) => (x ? esc(x) : '<span class="unknown">미확인</span>');
    const appYear = r.appYear || (fromSeed ? '2028학년도 대입' : '');
    const verify = r.verify || (fromSeed && /검증 대기/.test(meta.status || '') ? '검증 대기' : '');
    const src = r.srcUrl ? `<a href="${esc(r.srcUrl)}" target="_blank" rel="noopener">출처 링크 ↗</a>` : v('');
    const page = r.srcPage || recRef(r);
    return `<p class="prov">적용 ${v(appYear)} · 전형 ${v(r.track)} · 출처 ${src} · 원문 위치 ${v(page)} · 확인일 ${v(r.checkedAt)} · 상태 ${v(verify)}</p>`;
  }
  function str(v) { return v == null ? '' : String(v).trim(); }
  function squash(v) { return str(v).replace(/\s+/g, ''); }
  // 시트에 '3월', '03', '학기 전'처럼 적어도 '3', '준비'로 맞춘다
  function monthKey(v) {
    const s = str(v);
    const n = s.match(/^0?(\d{1,2})\s*월?$/);
    if (n) return n[1];
    return /^(학기\s*전|준비)$/.test(s) ? '준비' : s;
  }
  function truthy(v) { return v === true || /^(true|y|yes|o|★|1|v|✓|중요)$/i.test(str(v)); }
  // 외부 링크(http)와 사이트 안 화면 이동(#conv 등)만 허용한다
  function safeUrl(v) {
    const u = str(v);
    if (/^https?:\/\//i.test(u)) return u;
    return /^#[a-z]+$/.test(u) && VIEWS.includes(u.slice(1)) ? u : '';
  }
  function toISO(v) {
    const s = str(v);
    const m = s.match(/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})/);
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
  }
  function toTime(v) {
    const m = str(v).match(/^(\d{1,2}):(\d{2})/);
    return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  }
  function esc(v) {
    return str(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fix2(n) { return (Math.round(n * 100) / 100).toFixed(2); }
  function cssEsc(v) { return window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'); }

  // ───────── 날짜

  function readToday() {
    // 미리보기용: 주소 끝에 ?today=2027-08-20 을 붙이면 그날 기준으로 보여 준다
    const q = toISO(new URLSearchParams(location.search).get('today'));
    const d = q ? parseDate(q) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function parseDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
  function days(a, b) { return Math.round((b - a) / 86400000); }
  function md(iso) { const d = parseDate(iso); return `${d.getMonth() + 1}.${d.getDate()}`; }
  function range(e) {
    let out;
    if (!e.end || e.end === e.date) out = md(e.date);
    else {
      const a = parseDate(e.date); const b = parseDate(e.end);
      out = a.getMonth() === b.getMonth() ? `${md(e.date)}~${b.getDate()}` : `${md(e.date)}~${md(e.end)}`;
    }
    return e.time ? `${out} ${e.time}` : out;
  }
  function hhmm(d) { return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; }
  function baseYear() { return Number(state.data.settings.year) || 2027; }
  function monthYM(m) {
    const y = baseYear();
    if (m === '준비') return [y, 2];
    const n = Number(m);
    return n >= 3 ? [y, n] : [y + 1, n];
  }
  function monthOfDate(d) {
    const y = baseYear();
    if (d < new Date(y, 2, 1)) return '준비';
    if (d >= new Date(y + 1, 2, 1)) return '2';
    return String(d.getMonth() + 1);
  }
  function monthLabel(m) { return m === '준비' ? '학기 전' : `${m}월`; }
  function monthShort(m) { return m === '준비' ? '준비' : `${m}월`; }
  function eventsIn(m) {
    const [y, n] = monthYM(m);
    const first = new Date(y, n - 1, 1); const last = new Date(y, n, 0);
    return state.data.events.filter((e) => parseDate(e.date) <= last && parseDate(e.end || e.date) >= first);
  }

  // ───────── 업무와 진행

  function tasksFor(m) {
    const list = state.data.tasks.filter((t) => t.month === m).map((t) => Object.assign({ key: t.id }, t));
    if (m !== '준비') {
      state.data.tasks.filter((t) => t.month === '매월')
        .forEach((t) => list.push(Object.assign({ key: `${t.id}@${m}`, recurring: true }, t)));
    }
    return list;
  }
  function entry(key, cls) { return ((state.progress[cls || state.cls] || {})[key]) || null; }
  function isDone(key, cls) { const e = entry(key, cls); return !!(e && e.done); }
  function monthStats(m, cls) {
    const list = tasksFor(m);
    return { total: list.length, done: list.filter((t) => isDone(t.key, cls)).length };
  }
  function pct(s) { return s.total ? Math.round((s.done / s.total) * 100) : 0; }

  function saveLocal() { if (!state.live) sset(LS, scope('progress'), state.progress); }

  // 화면에 먼저 반영하고(낙관적 갱신), 시트 연결 중이면 같은 업무의 요청을 순서대로 보낸다.
  // 바뀐 칸만 보내고, 시트의 수정 시각(srv)이 다르면 서버가 거절해 최신 내용을 돌려준다.
  function saveEntry(key, patch) {
    if (!state.cls) { toast('먼저 우리 반을 골라 주세요.'); $('#classSelect').focus(); return Promise.resolve(false); }
    const cls = state.cls;
    const byCls = state.progress[cls] || (state.progress[cls] = {});
    const before = byCls[key] ? Object.assign({}, byCls[key]) : null;
    const token = `${Date.now()}-${Math.random()}`;
    byCls[key] = Object.assign({ done: false, memo: '' }, before, patch, { at: new Date().toISOString(), token });
    if (!state.live) { delete byCls[key].token; byCls[key].uploaded = false; saveLocal(); return Promise.resolve(true); }

    const qk = `${cls}|${key}`;
    state.saving.add(qk);
    const run = () => api('check', { cls, task: key, patch, prevAt: (state.progress[cls][key] || {}).srv || '' })
      .then((res) => {
        const cur = state.progress[cls][key];
        const e = res.entry || {};
        // 그사이 이 화면에서 더 새로 바꾼 값이 있으면 그 값은 지키고 수정 시각만 받아 둔다
        state.progress[cls][key] = cur && cur.token !== token
          ? Object.assign({}, cur, { srv: e.at })
          : { done: !!e.done, memo: e.memo || '', at: e.at, srv: e.at };
        return true;
      })
      .catch((err) => {
        const cur = state.progress[cls][key];
        if (err.conflict && err.entry) {
          state.progress[cls][key] = { done: !!err.entry.done, memo: err.entry.memo || '', at: err.entry.at, srv: err.entry.at };
          toast('다른 화면에서 먼저 고친 내용이 있어 시트의 최신 내용을 불러왔습니다. 다시 확인해 주세요.');
        } else {
          // 더 새 변경이 없을 때만 되돌린다
          if (cur && cur.token === token) { if (before) state.progress[cls][key] = before; else delete state.progress[cls][key]; }
          toast(`시트에 저장하지 못했습니다: ${err.message} 화면은 저장 전 상태로 돌아갔습니다.`);
        }
        return false;
      })
      .finally(() => { state.saving.delete(qk); if (state.view === 'month') keepFocus(views.month, renderMonth); });
    const chain = (state.queues[qk] || Promise.resolve()).then(run);
    state.queues[qk] = chain.catch(() => {});
    return chain;
  }

  // ───────── 서버(Apps Script)

  async function api(action, payload, timeoutMs) {
    // timeoutMs를 주면 그 시간 안에 답이 없을 때 요청을 멈춘다(다람이 AI 답변용)
    const ctrl = timeoutMs ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
    let res;
    try {
      res = await fetch(SCRIPT_URL, {
        method: 'POST',
        // text/plain 이어야 브라우저가 사전 요청(CORS preflight)을 보내지 않는다
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        // 반을 지정한 요청(체크·학생 진행·생기부 점검·연명부)에는 그 반 코드를 함께 보낸다
        body: JSON.stringify(Object.assign({ action, code: state.code }, payload && payload.cls ? { clsCode: clsCodeOf(payload.cls) } : {}, payload || {})),
        signal: ctrl ? ctrl.signal : undefined,
      });
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('답이 너무 늦어 기다리기를 멈췄습니다');
      throw err;
    } finally {
      clearTimeout(timer);
    }
    const json = await res.json();
    if (!json.ok) {
      const err = new Error(json.error || '요청을 처리하지 못했습니다.');
      err.conflict = !!json.conflict;
      err.entry = json.entry || null;
      throw err;
    }
    return json;
  }

  async function loadSheet() {
    if (!SCRIPT_URL) return;
    try {
      const res = await fetch(`${SCRIPT_URL}?action=data`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      state.data = normalize(json);
      state.source = 'sheet';
      state.fetchedAt = new Date();
      const rows = (json.recommend || []).filter((r) => str(r.univ) && str(r.unit));
      if (rows.length) {
        state.recommend = rows.map(normRec);
        state.recommendSource = 'sheet';
      }
      loadLocalState(); // 시트의 학교·학년도가 기본값과 다를 수 있다
    } catch (err) {
      console.warn(err);
      state.source = 'error';
    }
  }

  async function goLive(silent) {
    if (!SCRIPT_URL || !state.code) { state.live = false; return false; }
    try {
      const json = await api('progress');
      state.progress = {};
      (json.progress || []).forEach((p) => {
        (state.progress[p.cls] || (state.progress[p.cls] = {}))[p.task] = { done: !!p.done, memo: p.memo || '', at: p.at || '', srv: p.at || '' };
      });
      state.live = true;
      state.fetchedAt = new Date();
      loadTeacherData();
      // 우리 반 수시 진행 체크·생기부 점검·반 코드는 기다리지 않고 받아 두었다가, 그 화면을 보고 있으면 다시 그린다
      loadSusiSteps().then(() => { if (state.view === 'susi') renderSusiKeep(); });
      loadSelfCheck().then(() => { if (state.view === 'self') renderSelfKeep(); });
      checkClassAuth(false);
      return true;
    } catch (err) {
      state.live = false;
      state.progress = sget(LS, scope('progress'), {});
      state.susi.server = null;
      state.susi.steps = sget(LS, scope('susi-steps'), {});
      state.self.server = null;
      state.self.rows = sget(LS, scope('selfcheck'), {});
      if (!silent) throw err;
      toast(`학년 코드를 확인하지 못했습니다: ${err.message}`);
      return false;
    }
  }

  // 교사용으로 표시된 자료 링크는 학년 코드를 확인한 뒤에만 받는다
  async function loadTeacherData() {
    try {
      const json = await api('teacherData');
      const byId = new Map((json.resources || []).map((r) => [str(r.id), r]));
      state.data.resources = state.data.resources.map((r) => {
        const t = byId.get(r.id);
        return t ? Object.assign({}, r, { url: safeUrl(t.url), locked: false }) : r;
      });
      state.kyojik = (json.kyojik || []).map((k) => ({
        page: str(k.page), area: str(k.area), univ: str(k.univ), group: str(k.group), depts: str(k.depts),
      })).filter((k) => k.univ && k.depts);
      chat.provider = str(json.chat);
      chat.ai = json.ai || null;
      chatModeText();
      if (state.view === 'res' || state.view === 'month' || state.view === 'subj') render();
    } catch (err) { console.warn(err); }
  }

  // '이 기기'에만 저장된 기록 중 시트로 아직 올리지 않은 것 (같은 학교·학년도만)
  function pendingLocal() {
    const local = sget(LS, scope('progress', 'local'), {});
    const list = [];
    Object.keys(local).forEach((cls) => Object.keys(local[cls] || {}).forEach((task) => {
      const e = local[cls][task];
      if (e && !e.uploaded && (e.done || e.memo)) list.push({ cls, task, e });
    }));
    return list;
  }

  // 사용자가 누를 때만 올린다. 시트에 이미 같은 반·업무 기록이 있으면 덮어쓰지 않고 보류한다
  async function uploadPending() {
    const list = pendingLocal();
    const local = sget(LS, scope('progress', 'local'), {});
    const classes = state.data.settings.classes;
    let ok = 0; let fail = 0; let held = 0;
    for (const { cls, task, e } of list) {
      if (!classes.includes(cls) || entry(task, cls)) { held++; continue; }
      try {
        const res = await api('check', { cls, task, patch: { done: !!e.done, memo: e.memo || '' }, prevAt: '' });
        const se = res.entry || {};
        (state.progress[cls] || (state.progress[cls] = {}))[task] = { done: !!se.done, memo: se.memo || '', at: se.at, srv: se.at };
        local[cls][task] = Object.assign({}, e, { uploaded: true });
        ok++;
      } catch (err) {
        if (err.conflict) held++; else fail++;
      }
    }
    sset(LS, scope('progress', 'local'), local);
    const parts = [`올림 ${ok}개`];
    if (fail) parts.push(`실패 ${fail}개(다시 시도할 수 있게 남겨 둠)`);
    if (held) parts.push(`보류 ${held}개(시트에 이미 기록이 있거나 반 목록에 없음)`);
    toast(parts.join(', '));
    renderPendingBox();
    render();
  }

  async function refresh(manual) {
    if (!SCRIPT_URL) { if (manual) toast('시트가 연결되지 않아 새로 불러올 내용이 없습니다.'); return; }
    if (state.saving.size) { if (manual) toast('저장 중인 내용이 있어 잠시 뒤에 다시 시도해 주세요.'); return; }
    await loadSheet();
    if (state.code) await goLive(true);
    state.forms = null;
    keepFocus(views[state.view], render);
    if (manual) toast(`새로 불러왔습니다 (${hhmm(new Date())}).`);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !SCRIPT_URL) return;
    const typing = document.activeElement && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName);
    if (!typing && (!state.fetchedAt || Date.now() - state.fetchedAt > AUTO_REFRESH_MS)) refresh(false);
  });

  // ───────── 공통 화면

  function render() {
    renderTop();
    const boot = $('#bootMsg');
    if (boot) boot.hidden = true;
    VIEWS.forEach((v) => { views[v].hidden = v !== state.view; });
    document.querySelectorAll('.nav [data-view], .tabbar [data-view], .more-sheet [data-view]').forEach((b) => {
      if (b.dataset.view === state.view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // 아래 탭 바에 없는 화면을 보고 있으면 '더보기'를 켠 상태로 둔다
    const inMore = !document.querySelector(`.tabbar [data-view="${state.view}"]`);
    if (inMore) $('#moreBtn').setAttribute('aria-current', 'page'); else $('#moreBtn').removeAttribute('aria-current');
    ({ month: renderMonth, year: renderYear, grade: renderGrade, susi: renderSusi, self: renderSelf, conv: renderConv, subj: renderSubj, forms: renderForms, res: renderRes, admin: renderAdmin })[state.view]();
  }

  // 다시 그린 뒤에도 키보드 초점이 같은 단추에 머물게 한다
  function keepFocus(container, fn) {
    const a = document.activeElement;
    let sel = null;
    if (a && container && container.contains(a) && a !== container) {
      const row = a.closest('[data-key]');
      // 우리 반 수시: 같은 학생·단계 단추가 표와 상세 창에 하나씩 있어 어느 쪽인지(where)까지 맞춘다
      if (a.dataset.susiStep) sel = `[data-susi-no="${cssEsc(a.dataset.susiNo)}"][data-susi-step="${cssEsc(a.dataset.susiStep)}"][data-susi-where="${cssEsc(a.dataset.susiWhere || 't')}"]`;
      else if (a.dataset.susiOpen) sel = `[data-susi-open="${cssEsc(a.dataset.susiOpen)}"]`;
      else if (a.dataset.selfItem) sel = `[data-self-item="${cssEsc(a.dataset.selfItem)}"]`;
      else if (a.dataset.selfPoint) sel = `[data-self-point="${cssEsc(a.dataset.selfPoint)}"]`;
      else if (a.id) sel = `#${cssEsc(a.id)}`;
      else if (a.dataset.sub) sel = `[data-sub="${cssEsc(a.dataset.sub)}"]`;
      else if (row && a.dataset.act) sel = `[data-key="${cssEsc(row.dataset.key)}"] [data-act="${a.dataset.act}"]`;
      else if (a.dataset.month) sel = `[data-month="${cssEsc(a.dataset.month)}"]${a.classList.contains('cellbtn') ? `.cellbtn[data-cat="${cssEsc(a.dataset.cat || '')}"]` : ''}`;
      else if (a.dataset.filter) sel = `[data-filter="${cssEsc(a.dataset.filter)}"]`;
      else if (a.dataset.dir) sel = `[data-dir="${cssEsc(a.dataset.dir)}"]`;
      else if (a.dataset.sort) sel = `[data-sort="${cssEsc(a.dataset.sort)}"]`;
      else if (a.dataset.act) sel = `[data-act="${cssEsc(a.dataset.act)}"]`;
      else if (a.dataset.preset) sel = `[data-preset="${cssEsc(a.dataset.preset)}"]`;
      else if (a.dataset.mine) sel = `[data-mine="${cssEsc(a.dataset.mine)}"]`;
    }
    fn();
    if (sel) { const el = container.querySelector(sel); if (el) el.focus({ preventScroll: true }); }
  }

  function renderTop() {
    const s = state.data.settings;
    $('#brandSub').textContent = `${s.school ? s.school + ' · ' : ''}${s.year}학년도 · ${s.admissionYear} 대입`;
    const sel = $('#classSelect');
    sel.innerHTML = ['<option value="">반 선택</option>']
      .concat(s.classes.map((c) => `<option ${c === state.cls ? 'selected' : ''}>${esc(c)}</option>`)).join('');
    let text = '오프라인 모드 · 이 기기에만 저장';
    let st = 'local';
    if (state.source === 'error') { text = '시트 연결 실패 · 기본 데이터'; st = 'error'; }
    else if (state.live) { text = '시트 연결 · 체크 공유 중'; st = 'live'; }
    else if (state.source === 'sheet') { text = '시트 연결 · 체크는 이 기기에만'; st = 'sheet'; }
    $('#statusBtn').dataset.state = st;
    $('#statusText').textContent = text;
    $('#statusBtn').title = `${text} (눌러서 시트 연결 설정)`;
    $('#footSource').textContent = state.source === 'sheet'
      ? `업무 데이터: 구글 시트${state.fetchedAt ? ` (마지막으로 불러온 시각 ${state.fetchedAt.toLocaleString('ko-KR')})` : ''}`
      : '업무 데이터: 기본 데이터(site/data.js)';
  }

  function catDot(cat) { return `<span class="dotcat" style="--c:${CAT_COLORS[cat] || '#7d8590'}">${esc(cat)}</span>`; }
  // 기본 자료의 적용 대상(설정 탭의 학년도·대입 학년도). 모든 화면 머리에 작게 붙인다
  function scopeText() {
    const s = state.data.settings;
    return `${esc(s.year)}학년도 고3 · ${esc(s.admissionYear)}학년도 대입 기준`;
  }
  function head(over, title, lead) {
    return `<header class="page-head"><p class="overline">${over}<span class="scope-chip">${scopeText()}</span></p><h1 tabindex="-1">${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</header>`;
  }

  // ───────── 월별 업무

  function upcomingHtml() {
    const list = state.data.events.filter((e) => e.star && parseDate(e.end || e.date) >= today).slice(0, 4);
    if (!list.length) return '<p class="muted" style="margin:0;font-size:13px">남은 주요 일정이 없습니다.</p>';
    return list.map((e) => {
      const d = days(today, parseDate(e.date));
      const label = d > 0 ? `D-${d}` : (d === 0 ? 'D-DAY' : '진행 중');
      return `<div class="dd ${d <= 0 ? 'now' : ''}"><b>${label}</b><span>${esc(e.title)}<small>${range(e)} (${WEEK[parseDate(e.date).getDay()]})</small></span></div>`;
    }).join('');
  }

  function ringHtml(p, done, total) {
    const r = 46; const c = 2 * Math.PI * r;
    return `<div class="ring" role="img" aria-label="진행률 ${p}%">
      <svg viewBox="0 0 108 108"><circle class="track" cx="54" cy="54" r="${r}"/><circle class="val" cx="54" cy="54" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}"/></svg>
      <div><b>${p}%</b><small>${done}/${total}</small></div></div>`;
  }

  function pendingNoticeHtml() {
    if (!state.live) return '';
    const n = pendingLocal().length;
    return n ? `<div class="notice warn" style="margin:0 0 14px"><span>이 기기에만 저장된 ${esc(state.data.settings.year)}학년도 기록 ${n}개가 있습니다. 자동으로 올리지 않습니다.</span>
      <button class="btn" data-open-settings>확인하고 올리기</button></div>` : '';
  }

  function renderMonth() {
    const m = state.month;
    const info = state.data.months.find((x) => x.month === m) || { title: '', focus: '' };
    const now = monthOfDate(today);
    const rail = MONTHS.map((x) => {
      const s = monthStats(x);
      return `<button class="month-pill ${x === now ? 'now' : ''}" data-month="${x}" aria-pressed="${x === m}" aria-label="${monthLabel(x)} 업무 ${s.total}개 중 ${s.done}개 완료">
        <strong>${monthShort(x)}</strong><small>${s.done}/${s.total}</small>
        <div class="bar"><i style="width:${pct(s)}%"></i></div></button>`;
    }).join('');

    const tasks = tasksFor(m);
    const stats = monthStats(m);
    const events = eventsIn(m);
    const shown = tasks.filter((t) => {
      if (state.filter === 'star') return t.star;
      if (state.filter === 'todo') return !isDone(t.key);
      if (state.filter === 'done') return isDone(t.key);
      return true;
    });

    const groups = [];
    shown.forEach((t) => {
      const name = t.recurring ? '매월 반복' : t.cat;
      let g = groups.find((x) => x.name === name);
      if (!g) groups.push(g = { name, cat: t.recurring ? '' : t.cat, items: [] });
      g.items.push(t);
    });
    groups.sort((a, b) => (a.name === '매월 반복') - (b.name === '매월 반복'));

    const eventHtml = events.length ? events.map((e) => {
      const past = parseDate(e.end || e.date) < today;
      return `<div class="event ${e.star ? 'star' : ''} ${past ? 'past' : ''}">
        <div class="d">${range(e)}<small>${esc(e.type)}</small></div>
        <div class="t">${e.star ? '<span class="star" aria-label="중요">★</span> ' : ''}${esc(e.title)}${e.note ? `<br><small class="muted">${esc(e.note)}</small>` : ''}</div></div>`;
    }).join('') : '<p class="muted" style="margin:6px 0 0;font-size:13px">이 달에 등록된 일정이 없습니다. 학사일정은 시트의 \'일정\' 탭에 추가하세요.</p>';

    const filters = [['all', '전체'], ['star', '★ 꼭 챙길 것'], ['todo', '남은 것'], ['done', '완료']]
      .map(([k, v]) => `<button data-filter="${k}" aria-pressed="${state.filter === k}">${v}</button>`).join('');

    views.month.innerHTML = `
      <section class="hero">
        <div class="card hero-main">
          <div class="hero-text">
            <p class="hero-month"><b>${monthLabel(m)}</b><span>${m === now ? '이번 달' : esc(state.data.settings.year) + '학년도'}</span><span class="scope-chip">${scopeText()}</span></p>
            <h1 tabindex="-1">${esc(info.title)}</h1>
            <p>${esc(info.focus)}</p>
          </div>
          ${ringHtml(pct(stats), stats.done, stats.total)}
        </div>
        <aside class="card upcoming"><h2>다가오는 주요 일정</h2>${upcomingHtml()}</aside>
      </section>
      <div class="month-rail" role="group" aria-label="달 선택">${rail}</div>
      <div class="month-body">
        <div>
          <div class="toolbar">
            <div class="seg" role="group" aria-label="업무 거르기">${filters}</div>
            <div class="right">
              ${SCRIPT_URL ? '<button class="btn" data-act="refresh">새로고침</button>' : ''}
              <button class="btn" data-act="expand">${state.open.size ? '모두 접기' : '모두 펼치기'}</button>
              <button class="btn" data-act="print">이 달 인쇄</button>
            </div>
          </div>
          ${pendingNoticeHtml()}
          ${state.cls ? '' : '<p class="notice" style="margin:0 0 14px">우리 반을 고르면 체크와 메모가 반별로 저장됩니다.</p>'}
          ${groups.length ? groups.map((g) => `
            <section class="group">
              <h3 class="group-title">${g.cat ? catDot(g.cat) : '<span class="dotcat">매월 반복</span>'}<small>${g.items.filter((t) => isDone(t.key)).length}/${g.items.length}</small></h3>
              <div class="card tasks">${g.items.map(taskHtml).join('')}</div>
            </section>`).join('') : '<div class="empty">조건에 맞는 업무가 없습니다.</div>'}
        </div>
        <aside class="card events-box"><h2>이 달의 일정</h2>${eventHtml}</aside>
      </div>`;
    // 좁은 화면에서 고른 달이 달 막대 가운데 오게 한다 (페이지는 스크롤하지 않음)
    const railEl = views.month.querySelector('.month-rail');
    const pill = railEl.querySelector('[aria-pressed="true"]');
    if (pill) railEl.scrollLeft = pill.offsetLeft - railEl.offsetLeft - (railEl.clientWidth - pill.offsetWidth) / 2;
  }

  function linkBtn(r) {
    if (!r.url) {
      return r.locked
        ? `<span class="btn off" title="교사용 자료입니다. 학년 코드를 넣으면 열립니다">${esc(r.name)} · 교사용(코드 필요)</span>`
        : `<span class="btn off" title="시트의 '자료' 탭에 링크를 넣으면 열립니다">${esc(r.name)} · 링크 미등록</span>`;
    }
    return r.url.startsWith('#')
      ? `<a class="btn" href="${esc(r.url)}">${esc(r.name)} →</a>`
      : `<a class="btn" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)} ↗</a>`;
  }

  function taskHtml(t) {
    const e = entry(t.key);
    const done = !!(e && e.done);
    const open = state.open.has(t.key);
    const saving = state.saving.has(`${state.cls}|${t.key}`);
    let status = '';
    if (saving) status = '<span class="chip soon">저장 중…</span>';
    else if (done) status = `<span class="chip done">완료${e.at ? ' ' + md(e.at.slice(0, 10)) : ''}</span>`;
    else if (t.due) {
      const d = days(today, parseDate(t.due));
      if (d < 0) status = '<span class="chip late">기한 지남</span>';
      else if (d <= 7) status = `<span class="chip soon">${d === 0 ? '오늘까지' : 'D-' + d}</span>`;
    }
    const links = t.links.map((id) => {
      const r = state.data.resources.find((x) => x.id === id);
      return r ? linkBtn(r) : '';
    }).join('');
    const memo = (e && e.memo) || '';
    const detailId = `detail-${t.key.replace(/[^\w-]/g, '_')}`;
    return `<article class="task ${done ? 'is-done' : ''}" data-key="${esc(t.key)}">
      <div class="task-row">
        <button class="check" data-act="check" aria-pressed="${done}" aria-label="${esc(t.title)} 완료 표시" ${saving ? 'aria-busy="true"' : ''}>${CHECK_SVG}</button>
        <div class="task-main">
          <button class="task-title" data-act="open" aria-expanded="${open}" aria-controls="${detailId}">${t.star ? '<span class="star" aria-label="꼭 챙길 업무">★</span> ' : ''}${esc(t.title)}</button>
          <div class="task-meta">${t.recurring ? catDot(t.cat) : ''}<span>${esc(t.when)}</span>${status}${memo && !open ? '<span class="has-memo">메모 있음</span>' : ''}</div>
        </div>
      </div>
      <div class="task-detail" id="${detailId}" ${open ? '' : 'hidden'}>
        ${t.detail ? `<p>${esc(t.detail)}</p>` : ''}
        ${t.note ? `<p class="muted">${esc(t.note)}</p>` : ''}
        ${links ? `<div class="links">${links}</div>` : ''}
        <textarea class="memo" data-key="${esc(t.key)}" aria-label="${esc(t.title)} 메모" placeholder="우리 반 메모 (예: 미제출 3명, 9/2 재안내)">${esc(memo)}</textarea>
        <div class="memo-note">${state.live ? '메모는 시트에 저장되어 학년 코드를 아는 선생님 모두가 볼 수 있습니다. 학생 이름은 적지 마세요.' : '메모는 이 브라우저에만 저장됩니다. 학생 이름은 적지 마세요.'}</div>
      </div>
    </article>`;
  }

  views.month.addEventListener('click', async (ev) => {
    const pill = ev.target.closest('[data-month]');
    if (pill) { state.month = pill.dataset.month; state.open.clear(); keepFocus(views.month, renderMonth); return; }
    const f = ev.target.closest('[data-filter]');
    if (f) { state.filter = f.dataset.filter; keepFocus(views.month, renderMonth); return; }
    const act = ev.target.closest('[data-act]');
    if (!act) return;
    const row = act.closest('.task');
    const key = row && row.dataset.key;
    if (act.dataset.act === 'open') {
      state.open.has(key) ? state.open.delete(key) : state.open.add(key);
      keepFocus(views.month, renderMonth);
    } else if (act.dataset.act === 'check') {
      const done = !isDone(key);
      const p = saveEntry(key, { done });
      keepFocus(views.month, renderMonth); // 저장 중 표시
      const ok = await p;
      if (ok && done) toast(state.live ? '완료로 표시하고 시트에 저장했습니다.' : '완료로 표시했습니다(이 기기).');
    } else if (act.dataset.act === 'expand') {
      if (state.open.size) state.open.clear(); else tasksFor(state.month).forEach((t) => state.open.add(t.key));
      keepFocus(views.month, renderMonth);
    } else if (act.dataset.act === 'refresh') {
      refresh(true);
    } else if (act.dataset.act === 'print') {
      const before = new Set(state.open);
      tasksFor(state.month).forEach((t) => state.open.add(t.key));
      renderMonth();
      window.print();
      state.open = before;
      renderMonth();
    }
  });
  views.month.addEventListener('change', async (ev) => {
    if (!ev.target.classList.contains('memo')) return;
    const ok = await saveEntry(ev.target.dataset.key, { memo: ev.target.value.slice(0, 500) });
    if (ok) toast(state.live ? '메모를 시트에 저장했습니다.' : '메모를 이 기기에 저장했습니다.');
  });

  // ───────── 연간 흐름

  function renderYear() {
    const now = monthOfDate(today);
    const cats = FLOW_CATS.filter((c) => state.data.tasks.some((t) => t.cat === c && t.month !== '매월'));
    const headRow = MONTHS.map((m) => `<th scope="col" class="${m === now ? 'now-col' : ''}">${monthShort(m)}</th>`).join('');
    const rows = cats.map((c) => {
      const color = CAT_COLORS[c] || '#7d8590';
      const cells = MONTHS.map((m) => {
        const list = state.data.tasks.filter((t) => t.cat === c && t.month === m);
        if (!list.length) return `<td class="${m === now ? 'now-col' : ''}"></td>`;
        const hot = list.some((t) => t.star);
        const title = list.map((t) => (t.star ? '★ ' : '') + t.title).join('\n');
        return `<td class="on ${hot ? 'hot' : ''} ${m === now ? 'now-col' : ''}" style="--c:${color}">
          <button class="cellbtn" data-month="${m}" data-cat="${esc(c)}" title="${esc(title)}" aria-label="${monthLabel(m)} ${esc(c)} 업무 ${list.length}개${hot ? ', 꼭 챙길 업무 포함' : ''}. 누르면 그 달로 이동">${list.length}</button></td>`;
      }).join('');
      return `<tr><th scope="row" class="row">${catDot(c)}</th>${cells}</tr>`;
    }).join('');

    const cards = MONTHS.map((m) => {
      const info = state.data.months.find((x) => x.month === m) || { title: '', focus: '' };
      const stars = state.data.tasks.filter((t) => t.month === m && t.star);
      const s = monthStats(m);
      return `<button class="card ycard ${m === now ? 'now' : ''}" data-month="${m}">
        <span class="m">${monthLabel(m)}${m === now ? ' · 이번 달' : ''}</span>
        <h3>${esc(info.title)}</h3>
        <p>${esc(info.focus)}</p>
        ${stars.length ? `<ul>${stars.slice(0, 5).map((t) => `<li class="${isDone(t.id) ? 'done' : ''}">${esc(t.title)}</li>`).join('')}</ul>` : ''}
        <div class="foot-line"><span>업무 ${s.total}개</span><span>${state.cls ? `${esc(state.cls)} ${pct(s)}%` : ''}</span></div>
        <div class="bar" style="margin-top:6px"><i style="width:${pct(s)}%"></i></div>
      </button>`;
    }).join('');

    views.year.innerHTML = `
      ${head(`${esc(state.data.settings.year)}학년도 · ${esc(state.data.settings.admissionYear)} 대입`, '고3 담임의 1년 흐름',
        '3월 1차 상담에서 시작해 6월 2차 상담, 8월 하반기 모의평가와 최종 상담, 9월 원서, 10~11월 면접, 12월 정시 상담으로 이어집니다. 칸을 누르면 그 달로 이동합니다.')}
      <div class="card flow">
        <table><caption class="sr-only">분류별·달별 업무 수</caption><thead><tr><th scope="col"><span class="sr-only">분류</span></th>${headRow}</tr></thead><tbody>${rows}</tbody></table>
        <div class="flow-legend"><span>숫자 = 그 달의 업무 수</span><span><i style="background:#3b6fd8"></i>꼭 챙길 업무가 있는 달</span><span><i style="background:color-mix(in srgb,#3b6fd8 18%,var(--surface))"></i>일반 업무</span>
        <button class="btn" data-act="ics" style="margin-left:auto">일정을 캘린더 파일(.ics)로 받기</button></div>
      </div>
      <div class="year-grid">${cards}</div>`;
  }

  views.year.addEventListener('click', (ev) => {
    const go = ev.target.closest('[data-month]');
    if (go) { state.month = go.dataset.month; state.open.clear(); switchView('month'); return; }
    if (ev.target.closest('[data-act="ics"]')) downloadIcs();
  });

  // RFC 5545: 한 줄은 75바이트를 넘지 않게 접는다(한글은 3바이트)
  function icsFold(line) {
    const out = []; let cur = ''; let bytes = 0;
    for (const ch of line) {
      const b = new TextEncoder().encode(ch).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function downloadIcs() {
    const s = state.data.settings;
    const prefix = `${s.year}-${hash(s.school || '학교')}`;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const icsEsc = (v) => str(v).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');
    const day = (iso) => iso.replace(/-/g, '');
    const next = (iso) => { const d = parseDate(iso); d.setDate(d.getDate() + 1); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
    // 한국 시각(UTC+9)을 UTC로 바꿔 적는다
    const utc = (iso, time, addMin) => {
      const [y, mo, d] = iso.split('-').map(Number); const [h, mi] = time.split(':').map(Number);
      const t = new Date(Date.UTC(y, mo - 1, d, h - 9, mi + (addMin || 0)));
      return t.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    };
    const items = [];
    state.data.events.forEach((e) => {
      const id = e.id || hash(`${e.date}|${e.title}`);
      const desc = [e.type, e.note].filter(Boolean).join(' · ');
      if (e.time && e.end && e.end !== e.date) {
        items.push({ uid: `${prefix}-ev-${id}`, allDay: true, start: e.date, end: e.end, title: e.title, desc });
        items.push({ uid: `${prefix}-ev-${id}-due`, start: e.end, time: e.time, title: `${e.title} 마감(${e.time})`, desc });
      } else if (e.time) {
        items.push({ uid: `${prefix}-ev-${id}`, start: e.date, time: e.time, title: `${e.title}(${e.time})`, desc });
      } else {
        items.push({ uid: `${prefix}-ev-${id}`, allDay: true, start: e.date, end: e.end || e.date, title: e.title, desc });
      }
    });
    state.data.tasks.filter((t) => t.due && t.star).forEach((t) => {
      items.push({ uid: `${prefix}-task-${t.id}`, allDay: true, start: t.due, end: t.due, title: `[담임] ${t.title}`, desc: t.detail });
    });
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hr-helper//KO', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:고3 담임 ${s.year}`];
    items.forEach((it) => {
      lines.push('BEGIN:VEVENT', `UID:${it.uid}@hr-helper`, `DTSTAMP:${stamp}`);
      if (it.allDay) lines.push(`DTSTART;VALUE=DATE:${day(it.start)}`, `DTEND;VALUE=DATE:${next(it.end)}`);
      else lines.push(`DTSTART:${utc(it.start, it.time)}`, `DTEND:${utc(it.start, it.time, 30)}`);
      lines.push(icsFold(`SUMMARY:${icsEsc(it.title)}`), icsFold(`DESCRIPTION:${icsEsc(it.desc)}`), 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    saveFile(`고3담임_${s.year}_일정.ics`, lines.join('\r\n'), 'text/calendar;charset=utf-8');
    toast(`${items.length}개 일정을 담았습니다. 구글 캘린더 > 설정 > 가져오기에서 올리세요.`);
  }
  function saveFile(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ───────── 학년 현황

  function renderGrade() {
    const top = head('학년 공유', '반별 진행 현황', '반마다 어떤 업무를 마쳤는지 한 표로 봅니다. 학년 코드를 넣은 선생님들의 체크가 모입니다.');
    if (!state.live) { views.grade.innerHTML = top + needLiveHtml('학년 현황'); return; }
    const classes = state.data.settings.classes;
    const now = monthOfDate(today);
    const headRow = MONTHS.map((m) => `<th scope="col" style="${m === now ? 'color:var(--accent)' : ''}">${monthShort(m)}</th>`).join('');
    const rows = classes.map((c) => {
      const cells = MONTHS.map((m) => {
        const p = pct(monthStats(m, c));
        return `<td><span class="pct" style="background:color-mix(in srgb,var(--ok) ${Math.round(p * 0.32)}%,transparent)">${p}%</span></td>`;
      }).join('');
      return `<tr class="${c === state.cls ? 'mine' : ''}"><th scope="row" class="cls">${esc(c)}</th>${cells}</tr>`;
    }).join('');

    const gm = state.gradeMonth;
    const tasks = tasksFor(gm);
    const memos = [];
    const detailRows = tasks.map((t) => `<tr><th scope="row" class="task-name">${t.star ? '<span class="star" aria-label="중요">★</span> ' : ''}${esc(t.title)}</th>${classes.map((c) => {
      const e = entry(t.key, c);
      if (e && e.memo) memos.push({ t, c, memo: e.memo });
      return `<td>${e && e.done ? '<span class="y" aria-label="완료">✓</span>' : '<span class="n" aria-label="미완료">·</span>'}${e && e.memo ? '<sup aria-label="메모 있음">✎</sup>' : ''}</td>`;
    }).join('')}</tr>`).join('');

    views.grade.innerHTML = `${top}
      <div class="card grade-table">
        <h2 class="card-title" style="margin-bottom:10px">반별 · 달별 진행률</h2>
        <table><thead><tr><th scope="col" class="cls">반</th>${headRow}</tr></thead><tbody>${rows}</tbody></table>
      </div>
      <div class="card grade-table">
        <div class="grade-sub">
          <h2 class="card-title" style="margin:0">업무별로 보기</h2>
          <label class="sr-only" for="gradeMonth">달 선택</label>
          <select id="gradeMonth">${MONTHS.map((m) => `<option value="${m}" ${m === gm ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>
        </div>
        <table><thead><tr><th scope="col" class="cls">업무</th>${classes.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${detailRows}</tbody></table>
        <h3 class="card-title" style="margin:18px 0 8px">이 달 메모 (✎)</h3>
        ${memos.length ? `<ul class="memo-list">${memos.map((x) => `<li><b>${esc(x.c)}</b> · ${esc(x.t.title)}<br><span>${esc(x.memo)}</span></li>`).join('')}</ul>` : '<p class="muted" style="margin:0;font-size:13px">메모가 없습니다.</p>'}
      </div>`;
  }
  views.grade.addEventListener('change', (ev) => {
    if (ev.target.id === 'gradeMonth') { state.gradeMonth = ev.target.value; keepFocus(views.grade, renderGrade); }
  });

  function needLiveHtml(title) {
    if (!SCRIPT_URL) {
      return `<div class="empty"><h3>${title}은 구글 시트를 연결하면 열립니다</h3>
        <ol><li>README의 「구글 시트 연결하기」대로 Apps Script를 배포합니다.</li>
        <li>웹 앱 주소를 <code>site/config.js</code>에 넣고 다시 올립니다.</li><li>연결 단추에서 학년 코드를 넣습니다.</li></ol></div>`;
    }
    return `<div class="empty"><h3>학년 코드를 넣으면 ${title}이 열립니다</h3>
      <p><button class="btn dark" data-open-settings>학년 코드 넣기</button></p></div>`;
  }

  // ───────── 우리 반 수시 진행(13차)
  //
  // 학생마다 수시 준비 단계를 체크한다. 칸을 누를 때마다 할 일 → 완료 → 해당 없음 → 할 일.
  // 저장 위치를 나눈다(학생 개인정보를 서버·다른 선생님·AI로 보내지 않기 위해):
  //  - 단계 체크(반·번호·단계·상태): 학년 코드가 있고 서버가 13차면 시트 「학생 진행」 탭, 아니면 이 브라우저
  //  - 학생 이름·출결·비고·상담일지: 늘 이 브라우저(localStorage)에만. 다른 기기로는 백업 파일로 옮긴다
  // 단계 키는 Code.gs의 STUDENT_STEPS와 같게 유지한다. 순서는 실제 일 순서(상담 → 결정 → 가입 → 추천 → 원서 → 면접 → 결과 → 정시)
  // 14차(선생님 선택): 학교장 추천 두 단계를 하나로, 통합회원 가입을 수시 결정 바로 뒤로, '대교협 입력' 이름을 알기 쉽게,
  //   면접 단계와 수시 결과·정시 단계를 더함. group으로 표 머리에 '수시 준비'·'결과·정시' 묶음을 나눈다
  const SUSI_STEPS = [
    { key: 'counsel1', group: 'susi', name: '1차 상담', short: '1차 상담', hint: '희망 대학·전형, 수시·정시 비중을 처음 확인' },
    { key: 'susi', group: 'susi', name: '수시 지원 결정', short: '수시 결정', hint: '최종 상담에서 수시 지원 여부와 6장 윤곽 확정' },
    { key: 'join', group: 'susi', name: '원서접수 통합회원 가입', short: '통합 가입', hint: '원서 접수 사이트 통합회원 가입(방학 중 미리)' },
    { key: 'rec', group: 'susi', name: '학교장 추천(해당자)', short: '학교장 추천', hint: '추천 대상이면 추천 명단 확정·대학 제출까지 확인하고 완료, 대상이 아니면 해당 없음' },
    { key: 'csat', group: 'susi', name: '수능 원서 접수', short: '수능 원서', hint: '수능 응시원서 접수 확인' },
    { key: 'docs', group: 'susi', name: '특별전형 서류(농어촌 등)', short: '서류', hint: '지원자격 확인서 등 학교 발급 서류. 대상이 아니면 해당 없음' },
    { key: 'apply', group: 'susi', name: '원서 접수 완료(접수증)', short: '접수증', hint: '수시 원서 접수를 마치고 접수증(수험번호) 확인' },
    { key: 'kcue', group: 'susi', name: '대교협 지원 현황 입력', short: '대교협 입력', hint: '학교에서 정한 대교협 입력(지원 현황)을 마쳤는지' },
    { key: 'interview', group: 'susi', name: '면접 준비·응시(해당자)', short: '면접', hint: '면접이 있는 학생: 모의면접·면접 응시 확인. 면접이 없으면 해당 없음' },
    { key: 'final', group: 'susi', name: '수시 마무리 확인', short: '수시 마무리', hint: '수시 원서·서류·면접까지 빠진 것 없이 마무리' },
    { key: 'susiPass', group: 'after', name: '수시 합격 확인', short: '수시 합격', hint: '최초·충원 합격 여부를 학생이 직접 조회했는지 확인. 예비 순위는 포기 불가' },
    { key: 'susiReg', group: 'after', name: '수시 등록 확인', short: '수시 등록', hint: '1개 대학에만 등록(문서등록·예치금). 수시 합격자는 정시·추가모집 지원 불가' },
    { key: 'jCounsel', group: 'after', name: '정시 상담', short: '정시 상담', hint: '수능 성적으로 가·나·다군 상담. 수시 합격자는 해당 없음' },
    { key: 'jApply', group: 'after', name: '정시 원서 접수', short: '정시 원서', hint: '가·나·다군 각 1곳씩 접수 확인' },
    { key: 'jPass', group: 'after', name: '정시 합격 확인', short: '정시 합격', hint: '최초·충원 합격 확인' },
    { key: 'jReg', group: 'after', name: '정시 등록 확인', short: '정시 등록', hint: '1개 대학에만 등록' },
    { key: 'addm', group: 'after', name: '추가모집(해당자)', short: '추가모집', hint: '미합격 학생 추가모집 안내·지원. 대상이 아니면 해당 없음' },
  ];
  const SUSI_GROUPS = [{ key: 'susi', name: '수시 준비' }, { key: 'after', name: '결과·정시' }];
  const SUSI_NEXT = { '': 'done', done: 'na', na: '' };
  const SUSI_LABEL = { '': '할 일', done: '완료', na: '해당 없음' };
  const SUSI_MAX_NO = 60;

  function susiLocalKey(cls) { return yearKey(`susi-local:${cls}`); }
  // 14차: 반 코드가 맞아 시트 연명부를 받았으면 명단은 시트 것을 쓴다(fromSheet). 상담일지·출결·비고는 그래도 이 브라우저에만 둔다
  function susiSheetList(cls) {
    const a = state.clsAuth[cls];
    return state.live && a && a.valid && Array.isArray(state.susi.roster[cls]) ? state.susi.roster[cls] : null;
  }
  function susiLocal(cls) {
    const d = sget(LS, susiLocalKey(cls), null) || {};
    const localList = Array.isArray(d.list) ? d.list : [];
    const sheetList = susiSheetList(cls);
    return { list: sheetList || localList, localList, fromSheet: !!sheetList, notes: d.notes && typeof d.notes === 'object' ? d.notes : {} };
  }
  // 시트 명단을 쓰는 중에는 이름을 이 브라우저에 다시 적지 않는다(예전에 넣어 둔 이 브라우저 명단은 그대로 둔다)
  function saveSusiLocal(cls, d) { sset(LS, susiLocalKey(cls), { list: d.fromSheet ? d.localList : d.list, notes: d.notes }); }
  // 시트 연명부 받기: 반 코드가 정해져 있고 맞을 때만 서버가 이름을 내준다
  async function loadRoster(cls) {
    const a = state.clsAuth[cls];
    if (!state.live || !a || !a.valid) { delete state.susi.roster[cls]; return; }
    try {
      const json = await api('roster', { cls });
      state.susi.roster[cls] = (json.list || []).map((s) => ({ no: String(s.no), name: String(s.name || '') }));
    } catch (err) {
      delete state.susi.roster[cls];
    }
  }
  function susiShared() { return state.live && state.susi.server === true; }
  function stepOf(cls, no, key) { return (((state.susi.steps[cls] || {})[no]) || {})[key] || null; }
  function susiDay(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  // 학년 코드를 확인한 뒤 시트의 단계 체크를 받는다. 12차 이하 서버면('알 수 없는 요청') 이 브라우저에 저장한다
  async function loadSusiSteps() {
    if (!state.live) { state.susi.server = null; state.susi.steps = sget(LS, scope('susi-steps'), {}); return; }
    try {
      const json = await api('students');
      const steps = {};
      (json.students || []).forEach((r) => {
        const byCls = steps[r.cls] || (steps[r.cls] = {});
        const byNo = byCls[r.no] || (byCls[r.no] = {});
        byNo[r.step] = { state: r.state || '', at: r.at || '', srv: r.at || '' };
      });
      state.susi.steps = steps;
      state.susi.server = true;
    } catch (err) {
      state.susi.server = false;
      state.susi.steps = sget(LS, scope('susi-steps'), {});
    }
  }

  // 명단: 한 줄에 「번호 이름」. 학번(30701 홍길동)이면 끝 두 자리를 번호로, 숫자 하나만 넣으면 그 수만큼 번호만 만든다
  function parseRoster(text) {
    const t = String(text || '').trim();
    if (/^\d{1,2}$/.test(t)) return Array.from({ length: Math.min(Number(t), SUSI_MAX_NO) }, (_, i) => ({ no: String(i + 1), name: '' }));
    const out = [];
    let next = 1;
    t.split(/\r?\n/).forEach((line) => {
      const s = line.trim();
      if (!s) return;
      let m = s.match(/^(\d{3,5})[\s.)\-:]*(.*)$/);
      let no;
      let name;
      if (m) { no = Number(m[1].slice(-2)); name = m[2]; } else {
        m = s.match(/^(\d{1,2})?[\s.)\-:번]*(.*)$/);
        no = m[1] ? Number(m[1]) : next;
        name = m[2];
      }
      next = no + 1;
      if (no < 1 || no > SUSI_MAX_NO || out.some((x) => x.no === String(no))) return;
      out.push({ no: String(no), name: name.trim().slice(0, 20) });
    });
    return out.sort((a, b) => Number(a.no) - Number(b.no));
  }

  function susiStepButton(no, p, where) {
    const x = stepOf(state.cls, no, p.key);
    const s = x ? x.state : '';
    const busy = state.susi.saving.has(`${state.cls}|${no}|${p.key}`);
    const label = SUSI_LABEL[s];
    return `<button class="st st-${s || 'todo'}" data-susi-no="${esc(no)}" data-susi-step="${p.key}" data-susi-where="${where}"
      aria-label="${esc(no)}번 ${esc(p.name)}: ${label}" title="${esc(p.name)}: ${label}${p.hint ? ` · ${esc(p.hint)}` : ''}"${busy ? ' aria-busy="true"' : ''}>${s === 'done' ? '✓' : s === 'na' ? '–' : ''}</button>`;
  }
  function susiCount(no) {
    let done = 0;
    let need = 0;
    SUSI_STEPS.forEach((p) => {
      const x = stepOf(state.cls, no, p.key);
      if (!x || x.state !== 'na') need++;
      if (x && x.state === 'done') done++;
    });
    return { done, need };
  }

  // 명단을 어디에 저장하나: 반 코드가 맞으면 시트 연명부, 아니면 이 브라우저
  function susiRosterTarget() {
    const a = state.clsAuth[state.cls];
    return state.live && a && a.valid ? 'sheet' : 'local';
  }
  function susiRosterHtml(local) {
    // 시트 연명부가 비어 있으면 이 브라우저의 예전 명단을 채워 두어 한 번에 올릴 수 있게 한다
    const src = local.list.length ? local.list : local.localList;
    const text = src.map((s) => `${s.no} ${s.name}`.trim()).join('\n');
    return `<section class="card card-pad susi-roster">
      <h2>${esc(state.cls)} 학생 명단</h2>
      <p class="sub">한 줄에 한 명씩 「번호 이름」으로 넣으세요(예: 1 홍길동). 학번(30701 홍길동)도 됩니다. 이름 없이 학생 수만 숫자 하나로 넣어도 됩니다(예: 24).
        ${local.fromSheet || susiRosterTarget() === 'sheet' ? '명단은 시트 「연명부」 탭에 저장되고, 우리 반 코드를 넣은 선생님만 볼 수 있습니다.' : '명단은 이 브라우저에만 저장됩니다.'}</p>
      ${susiRosterTarget() === 'sheet' && !local.list.length && local.localList.length ? '<p class="notice"><span>이 브라우저에 예전에 넣은 명단이 있어 아래 칸에 넣어 두었습니다. 「명단 저장」을 누르면 시트 연명부로 올라갑니다.</span></p>' : ''}
      <label class="sr-only" for="susiRosterInput">학생 명단</label>
      <textarea id="susiRosterInput" class="memo" rows="10" placeholder="1 홍길동&#10;2 김철수&#10;3 이영희">${esc(text)}</textarea>
      <p class="susi-btns"><button class="btn dark" data-susi-act="roster-save">명단 저장</button>${local.list.length ? '<button class="btn" data-susi-act="roster-cancel">취소</button>' : ''}</p>
      ${local.list.length ? '<p class="muted small">명단에서 뺀 번호의 이름·출결·비고·상담일지는 이 브라우저에서 지워집니다. 단계 체크는 그대로 남습니다.</p>' : ''}
    </section>`;
  }

  function susiTableHtml(local) {
    const rows = local.list.map((s) => {
      const c = susiCount(s.no);
      const pct = c.need ? Math.round((c.done / c.need) * 100) : 100;
      const logs = ((local.notes[s.no] || {}).logs || []).length;
      const open = state.susi.open === s.no;
      return `<tr class="${open ? 'open' : ''}${c.need && c.done === c.need ? ' all' : ''}">
        <th scope="row" class="no">${esc(s.no)}</th>
        <td class="nm"><button class="susi-name" data-susi-open="${esc(s.no)}" aria-expanded="${open}">${esc(s.name || `${s.no}번`)}${logs ? `<small>상담 ${logs}</small>` : ''}</button></td>
        <td class="pg"><span class="bar"><i style="width:${pct}%"></i></span><small>${c.done}/${c.need}</small></td>
        ${SUSI_STEPS.map((p) => `<td class="stc">${susiStepButton(s.no, p, 't')}</td>`).join('')}</tr>`;
    }).join('');
    const foot = SUSI_STEPS.map((p) => {
      let d = 0;
      let a = 0;
      local.list.forEach((s) => { const x = stepOf(state.cls, s.no, p.key); if (!x || x.state !== 'na') a++; if (x && x.state === 'done') d++; });
      return `<td>${d}/${a}</td>`;
    }).join('');
    return `<section class="card susi-card">
      <div class="susi-tools">
        <p class="muted small">칸을 누르면 <b>할 일 → ✓ 완료 → – 해당 없음</b> 순으로 바뀝니다. 이름을 누르면 상담일지가 열립니다.</p>
        <p class="susi-btns" style="margin:0"><button class="btn" data-susi-act="csv">엑셀로 내보내기</button><button class="btn" data-susi-act="roster">명단 고치기</button></p>
      </div>
      <div class="susi-scroll"><table class="susi-table">
        <thead><tr class="grp"><th colspan="3"></th>${SUSI_GROUPS.map((g) => `<th scope="colgroup" colspan="${SUSI_STEPS.filter((p) => p.group === g.key).length}" class="g-${g.key}">${esc(g.name)}</th>`).join('')}</tr>
          <tr><th scope="col">번호</th><th scope="col">이름</th><th scope="col">진행</th>
          ${SUSI_STEPS.map((p, i) => `<th scope="col" class="sth" title="${esc(p.name)}${p.hint ? ` · ${esc(p.hint)}` : ''}"><span class="stn">${i + 1}</span>${esc(p.short)}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><th scope="row" colspan="3">완료 / 해당</th>${foot}</tr></tfoot>
      </table></div>
    </section>`;
  }

  function susiDetailHtml(local) {
    const no = state.susi.open;
    const s = local.list.find((x) => x.no === no);
    if (!s) return '';
    const note = local.notes[no] || {};
    const logs = (note.logs || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
    // 단계를 '수시 준비'·'결과·정시' 묶음으로 나눠 보여 준다(번호는 표와 같게 1부터 이어서)
    const steps = SUSI_GROUPS.map((g) => `<li class="grp-name">${esc(g.name)}</li>${SUSI_STEPS.map((p, i) => (p.group === g.key
      ? `<li>${susiStepButton(no, p, 'd')}<span><b>${i + 1}. ${esc(p.name)}</b>${p.hint ? `<small>${esc(p.hint)}</small>` : ''}</span></li>` : '')).join('')}`).join('');
    return `<section class="card card-pad susi-detail" id="susiDetail" aria-label="${esc(s.no)}번 학생 상세">
      <div class="susi-detail-head"><h2>${esc(s.no)}번 ${esc(s.name || '')}</h2><button class="btn" data-susi-act="close">닫기</button></div>
      <div class="susi-detail-grid">
        <div>
          <h3>진행 단계</h3>
          <ol class="susi-steps">${steps}</ol>
        </div>
        <div>
          <h3>상담일지 <small class="muted">이 브라우저에만 저장</small></h3>
          <form class="susi-log-form" data-susi-form="${esc(no)}">
            <label>날짜<input type="date" name="date" value="${susiDay(new Date())}" required></label>
            <label class="wide">상담 내용<textarea name="text" rows="3" maxlength="2000" required></textarea></label>
            <label class="wide">다음에 할 일<input name="next" maxlength="200" placeholder="예: 농어촌 지원자격 확인서 받아 오기"></label>
            <p class="susi-btns"><button class="btn dark" type="submit">상담 기록 추가</button></p>
          </form>
          ${logs.length ? `<ul class="susi-logs">${logs.map((l) => `<li>
            <div class="l-head"><b>${esc(l.date)}</b><button class="btn" data-susi-del="${esc(l.id)}">삭제</button></div>
            <p>${esc(l.text)}</p>${l.next ? `<p class="l-next">다음: ${esc(l.next)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">아직 상담 기록이 없습니다.</p>'}
          <h3><label for="susiAtt">출결 관련</label></h3>
          <textarea id="susiAtt" class="memo" data-susi-field="att" rows="2" maxlength="1000">${esc(note.att || '')}</textarea>
          <h3><label for="susiMemo">비고</label></h3>
          <textarea id="susiMemo" class="memo" data-susi-field="memo" rows="3" maxlength="2000">${esc(note.memo || '')}</textarea>
          <p class="muted small">출결·비고는 입력하는 대로 이 브라우저에 저장됩니다.</p>
        </div>
      </div>
    </section>`;
  }

  function susiBackupHtml() {
    return `<section class="card card-pad susi-backup">
      <h2>백업</h2>
      <p class="sub">이름·출결·비고·상담일지는 이 브라우저에만 있습니다. 브라우저 기록을 지우거나 다른 컴퓨터를 쓰면 보이지 않으니 가끔 백업 파일을 내려받아 두세요. 파일에 학생 정보가 들어 있으니 개인 저장소에만 두세요.</p>
      <p class="susi-btns">
        <button class="btn" data-susi-act="export">백업 내려받기</button>
        <label class="btn" for="susiImport">백업 불러오기</label><input type="file" id="susiImport" accept=".json,application/json" hidden>
        <button class="btn" data-susi-act="wipe">이 브라우저에서 지우기</button>
      </p>
    </section>`;
  }

  function renderSusi() {
    const cls = state.cls;
    // 다시 그려도 쓰던 상담 내용이 지워지지 않게 붙잡아 두었다가 돌려놓는다
    const form = views.susi.querySelector('.susi-log-form');
    const draft = form ? { no: form.dataset.susiForm, date: form.date.value, text: form.text.value, next: form.next.value } : null;
    const shared = susiShared();
    const where = shared ? '학년 시트 「학생 진행」 탭에 반·번호·단계만 저장(학년 코드를 아는 선생님이 볼 수 있음)'
      : state.live && state.susi.server === false ? '서버(Apps Script)가 아직 13차가 아니라 이 브라우저에만 저장' : '이 브라우저에만 저장';
    let body;
    if (!cls) body = '<div class="empty"><h3>우리 반을 먼저 골라 주세요</h3><p>왼쪽 아래(휴대폰은 위쪽)에서 반을 고르면 학생 명단을 넣을 수 있습니다.</p></div>';
    else {
      const local = susiLocal(cls);
      body = !local.list.length || state.susi.editRoster ? susiRosterHtml(local) : susiTableHtml(local) + susiDetailHtml(local);
    }
    const a = cls ? state.clsAuth[cls] : null;
    const lock = state.live && a && a.set && !a.valid
      ? `<p class="notice warn"><span>🔑 ${esc(cls)}은 반 코드가 정해져 있습니다. <b>시트 연결</b> 창에서 우리 반 코드를 넣어야 체크를 고치고 연명부를 볼 수 있습니다. <button class="btn" data-open-settings>반 코드 넣기</button></span></p>` : '';
    const names = cls && susiLocal(cls).fromSheet
      ? '<b>이름</b>: 시트 「연명부」(우리 반 코드를 넣은 선생님만 봄). <b>출결·비고·상담일지</b>: 이 브라우저에만 저장'
      : '<b>이름·출결·비고·상담일지</b>: 이 브라우저에만 저장';
    views.susi.innerHTML = `${head('업무 · 우리 반', '우리 반 수시 진행', '학생마다 수시 준비부터 결과·정시까지 단계를 체크하고 상담 내용을 적어 둡니다. 단계 순서는 실제 일 순서(상담 → 결정 → 가입 → 추천 → 원서 → 면접 → 결과 → 정시)입니다.')}
      <p class="notice susi-privacy"><span>🔒 <b>단계 체크</b>: ${where}. ${names}. 이름과 상담 내용은 다람이(AI)로 보내지 않습니다.</span></p>
      ${lock}
      ${body}
      ${cls ? susiBackupHtml() : ''}`;
    const f2 = views.susi.querySelector('.susi-log-form');
    if (draft && f2 && f2.dataset.susiForm === draft.no) { f2.date.value = draft.date; f2.text.value = draft.text; f2.next.value = draft.next; }
  }
  function renderSusiKeep() { if (state.view === 'susi') keepFocus(views.susi, renderSusi); }

  async function setSusiStep(no, key) {
    const cls = state.cls;
    if (!cls) return;
    const id = `${cls}|${no}|${key}`;
    if (state.susi.saving.has(id)) return;
    const byCls = state.susi.steps[cls] || (state.susi.steps[cls] = {});
    const byNo = byCls[no] || (byCls[no] = {});
    const cur = byNo[key] || { state: '', at: '', srv: '' };
    const next = SUSI_NEXT[cur.state || ''];
    if (!susiShared()) {
      byNo[key] = { state: next, at: new Date().toISOString() };
      sset(LS, scope('susi-steps'), state.susi.steps);
      renderSusiKeep();
      return;
    }
    byNo[key] = Object.assign({}, cur, { state: next });
    state.susi.saving.add(id);
    renderSusiKeep();
    try {
      const res = await api('studentCheck', { cls, no, step: key, state: next, prevAt: cur.srv || '' });
      byNo[key] = { state: res.entry.state, at: res.entry.at, srv: res.entry.at };
    } catch (err) {
      if (err.conflict && err.entry) {
        byNo[key] = { state: err.entry.state, at: err.entry.at, srv: err.entry.at };
        toast('다른 화면에서 먼저 고친 칸이라 최신 값으로 바꿨습니다. 다시 눌러 주세요.');
      } else {
        byNo[key] = cur;
        toast(`저장하지 못했습니다: ${err.message}`);
      }
    } finally {
      state.susi.saving.delete(id);
      renderSusiKeep();
    }
  }

  function saveRoster() {
    const cls = state.cls;
    const local = susiLocal(cls);
    const list = parseRoster($('#susiRosterInput').value);
    if (!list.length) { toast('명단을 읽지 못했습니다. 한 줄에 「번호 이름」으로 넣어 주세요.'); return; }
    const keep = new Set(list.map((s) => s.no));
    const lost = Object.keys(local.notes).filter((no) => !keep.has(no) && (local.notes[no].att || local.notes[no].memo || (local.notes[no].logs || []).length));
    if (lost.length && !window.confirm(`명단에서 빠진 ${lost.join(', ')}번의 출결·비고·상담일지를 이 브라우저에서 지웁니다. 계속할까요?`)) return;
    Object.keys(local.notes).forEach((no) => { if (!keep.has(no)) delete local.notes[no]; });
    const done = () => {
      state.susi.editRoster = false;
      if (state.susi.open && !keep.has(state.susi.open)) state.susi.open = '';
      renderSusi();
    };
    // 반 코드가 맞으면 시트 연명부로, 아니면 이 브라우저에 저장한다
    if (susiRosterTarget() === 'sheet') {
      const btn = $('[data-susi-act="roster-save"]');
      if (btn) btn.disabled = true;
      api('rosterSave', { cls, list }).then((res) => {
        state.susi.roster[cls] = (res.list || list).map((s) => ({ no: String(s.no), name: String(s.name || '') }));
        saveSusiLocal(cls, Object.assign({}, local, { fromSheet: true }));
        toast(`${cls} 학생 ${state.susi.roster[cls].length}명을 시트 연명부에 저장했습니다.`);
        done();
      }).catch((err) => {
        if (btn) btn.disabled = false;
        toast(`연명부를 저장하지 못했습니다: ${err.message}`);
      });
      return;
    }
    local.list = list;
    saveSusiLocal(cls, Object.assign({}, local, { fromSheet: false }));
    toast(`${cls} 학생 ${list.length}명을 저장했습니다(이 브라우저).`);
    done();
  }

  // 14차: 엑셀로 내보내기. 학생마다 한 줄(번호·이름·진행률·단계별 상태·출결·비고·상담일지)을 CSV로 내려받는다.
  // 엑셀이 한글을 깨뜨리지 않게 맨 앞에 BOM을 붙이고, 칸 안의 줄바꿈·쉼표·따옴표는 따옴표로 감싼다
  function susiCsv(cls) {
    const local = susiLocal(cls);
    const q = (v) => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ['번호', '이름', '진행(완료/해당)'].concat(SUSI_STEPS.map((p, i) => `${i + 1}. ${p.name}`), ['출결 관련', '비고', '상담일지']);
    const rows = local.list.map((s) => {
      const c = susiCount(s.no);
      const note = local.notes[s.no] || {};
      const logs = (note.logs || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((l) => `[${l.date}] ${l.text}${l.next ? ` (다음: ${l.next})` : ''}`).join('\n');
      return [s.no, s.name, `${c.done}/${c.need}`].concat(SUSI_STEPS.map((p) => SUSI_LABEL[(stepOf(cls, s.no, p.key) || {}).state || ''] || ''), [note.att || '', note.memo || '', logs]);
    });
    return '﻿' + [head].concat(rows).map((r) => r.map(q).join(',')).join('\r\n');
  }
  function exportSusiCsv() {
    const cls = state.cls;
    if (!cls || !susiLocal(cls).list.length) { toast('내보낼 명단이 없습니다.'); return; }
    const blob = new Blob([susiCsv(cls)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `우리반수시_${cls}_${susiDay(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('엑셀 파일(.csv)을 내려받았습니다. 학생 정보가 들어 있으니 개인 저장소에만 두세요.');
  }

  function exportSusi() {
    const s = state.data.settings;
    const classes = {};
    s.classes.forEach((c) => { const d = susiLocal(c); if (d.list.length || Object.keys(d.notes).length) classes[c] = d; });
    if (!Object.keys(classes).length) { toast('내려받을 명단·상담일지가 없습니다.'); return; }
    const data = { app: 'hr-helper', kind: 'susi-backup', v: 1, school: s.school, year: s.year, savedAt: new Date().toISOString(), classes,
      // 단계 체크가 시트에 있으면 시트가 원본이라 넣지 않는다
      steps: susiShared() ? null : sget(LS, scope('susi-steps'), {}) };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `우리반수시_백업_${s.year}_${susiDay(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function importSusi(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { toast('백업 파일을 읽지 못했습니다.'); return; }
    if (!data || data.kind !== 'susi-backup' || !data.classes || typeof data.classes !== 'object') { toast('「우리 반 수시」 백업 파일이 아닙니다.'); return; }
    const s = state.data.settings;
    const names = Object.keys(data.classes).filter((c) => s.classes.includes(c));
    if (!names.length) { toast('이 학년의 반 목록과 맞는 반이 파일에 없습니다.'); return; }
    if (String(data.year) !== String(s.year) && !window.confirm(`파일은 ${data.year}학년도 백업입니다. 지금 사이트(${s.year}학년도)로 불러올까요?`)) return;
    if (!window.confirm(`${names.join(', ')}의 명단·출결·비고·상담일지를 파일 내용으로 바꿉니다. 이 브라우저에 있던 같은 반 내용은 지워집니다. 계속할까요?`)) return;
    names.forEach((c) => { const d = data.classes[c] || {}; saveSusiLocal(c, { list: Array.isArray(d.list) ? d.list : [], notes: d.notes || {} }); });
    if (data.steps && !susiShared()) {
      const mine = sget(LS, scope('susi-steps'), {});
      names.forEach((c) => { if (data.steps[c]) mine[c] = data.steps[c]; });
      sset(LS, scope('susi-steps'), mine);
      state.susi.steps = mine;
    }
    state.susi.editRoster = false;
    toast(`${names.length}개 반을 불러왔습니다.`);
    renderSusi();
  }

  function wipeSusi() {
    const s = state.data.settings;
    const n = s.classes.filter((c) => { const d = susiLocal(c); return d.list.length || Object.keys(d.notes).length; }).length;
    if (!n) { toast('이 브라우저에 저장된 명단·상담일지가 없습니다.'); return; }
    if (!window.confirm(`이 브라우저에 저장된 ${s.year}학년도 ${n}개 반의 명단·출결·비고·상담일지를 지웁니다. 되돌릴 수 없으니 먼저 백업을 내려받으세요. 계속할까요?`)) return;
    s.classes.forEach((c) => sdel(LS, susiLocalKey(c)));
    if (!susiShared()) { sdel(LS, scope('susi-steps')); state.susi.steps = {}; }
    state.susi.open = '';
    toast('이 브라우저의 명단·상담일지를 지웠습니다.');
    renderSusi();
  }

  views.susi.addEventListener('click', (ev) => {
    const st = ev.target.closest('[data-susi-step]');
    if (st) { setSusiStep(st.dataset.susiNo, st.dataset.susiStep); return; }
    const op = ev.target.closest('[data-susi-open]');
    if (op) {
      state.susi.open = state.susi.open === op.dataset.susiOpen ? '' : op.dataset.susiOpen;
      renderSusi();
      const d = $('#susiDetail');
      if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const del = ev.target.closest('[data-susi-del]');
    if (del) {
      if (!window.confirm('이 상담 기록을 지울까요?')) return;
      const local = susiLocal(state.cls);
      const note = local.notes[state.susi.open];
      if (note) note.logs = (note.logs || []).filter((l) => l.id !== del.dataset.susiDel);
      saveSusiLocal(state.cls, local);
      renderSusi();
      return;
    }
    const act = ev.target.closest('[data-susi-act]');
    if (!act) return;
    const a = act.dataset.susiAct;
    if (a === 'roster') { state.susi.editRoster = true; renderSusi(); }
    else if (a === 'roster-cancel') { state.susi.editRoster = false; renderSusi(); }
    else if (a === 'roster-save') saveRoster();
    else if (a === 'close') { state.susi.open = ''; renderSusi(); }
    else if (a === 'export') exportSusi();
    else if (a === 'wipe') wipeSusi();
    else if (a === 'csv') exportSusiCsv();
  });
  views.susi.addEventListener('submit', (ev) => {
    const form = ev.target.closest('[data-susi-form]');
    if (!form) return;
    ev.preventDefault();
    const text = form.text.value.trim();
    if (!text) return;
    const local = susiLocal(state.cls);
    const no = form.dataset.susiForm;
    const note = local.notes[no] || (local.notes[no] = {});
    note.logs = (note.logs || []).concat([{ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date: form.date.value || susiDay(new Date()), text: text.slice(0, 2000), next: form.next.value.trim().slice(0, 200) }]);
    saveSusiLocal(state.cls, local);
    form.text.value = '';
    form.next.value = '';
    toast('상담 기록을 저장했습니다(이 브라우저).');
    renderSusi();
  });
  views.susi.addEventListener('input', (ev) => {
    const f = ev.target.dataset && ev.target.dataset.susiField;
    if (!f || !state.susi.open) return;
    const local = susiLocal(state.cls);
    const note = local.notes[state.susi.open] || (local.notes[state.susi.open] = {});
    note[f] = ev.target.value.slice(0, f === 'att' ? 1000 : 2000);
    saveSusiLocal(state.cls, local);
  });
  views.susi.addEventListener('change', (ev) => {
    if (ev.target.id !== 'susiImport' || !ev.target.files.length) return;
    importSusi(ev.target.files[0]);
    ev.target.value = '';
  });

  // ───────── 생기부 자체점검(14차)
  //
  // 학년부가 반마다 채우던 「대입전형자료 3학년 생기부 자체점검 리스트」 시트를 옮겼다.
  // 줄은 반, 칸은 점검 항목. 시점은 수시(학생부 작성기준일 8.31)·정시(11.30)·학년말 세 개.
  // 학생 정보가 없어 학년 시트 「생기부 점검」 탭에 반별로 저장하고, 우리 반 줄만 고칠 수 있다(반 코드가 정해진 반은 반 코드 필요).
  // 항목 키는 Code.gs의 SELF_ITEMS와 같게 유지한다. 기준일·주의는 해마다 바뀔 수 있으니 업무·일정 탭과 학교 안내로 확인한다
  const SELF_POINTS = [
    { key: 'susi', name: '수시', sub: '학생부 작성기준일 8.31', note: '행특 누가는 1학기 2회 필수' },
    { key: 'jungsi', name: '정시', sub: '학생부 작성기준일 11.30', note: '행특 누가는 학기당 2회 필수. 마감 날짜는 학교 안내(2026년은 12/17 오전까지)' },
    { key: 'end', name: '학년말', sub: '학년 마감', note: '수업일수가 학년 전체로 바뀜' },
  ];
  const SELF_ITEMS = [
    { key: 'days', area: '출결', name: '수업일수', hint: '시점마다 일수가 다름(학교 안내 확인)' },
    { key: 'attNote', area: '출결', name: '출결특기사항', hint: '같은 종류 결석 연속 5일, 지각·조퇴·결과 각 10일, 기타결석, 일일출결사유' },
    { key: 'auto', area: '창체', name: '자율 누가', hint: '' },
    { key: 'club', area: '창체', name: '동아리 누가', hint: '' },
    { key: 'career', area: '창체', name: '진로 누가', hint: '★ 진로희망분야 입력' },
    { key: 'volGroup', area: '창체', name: '단체봉사', hint: '개학식·방학식(정시·학년말은 수능 전후도)' },
    { key: 'volExtra', area: '창체', name: '교육과정 외 봉사', hint: '○○도우미' },
    { key: 'volSelf', area: '창체', name: '개인봉사', hint: '' },
    { key: 'volProj', area: '창체', name: '프로젝트 봉사', hint: '' },
    { key: 'reading', area: '독서', name: '독서', hint: '대입 미반영 항목' },
    { key: 'behavior', area: '행특', name: '행특 누가', hint: '2회 이상, 복붙 금지, 날짜 다르게' },
    { key: 'personal', area: '인적·학적', name: '인적·학적(주소 누가)', hint: '' },
    { key: 'subject', area: '교과', name: '교과 세특(특수기호)', hint: '특수기호 점검' },
    { key: 'violence', area: '학폭', name: '학교폭력 조치사항', hint: '' },
    { key: 'hours', area: '마감', name: '이수시간 반영 버튼', hint: '자율·동아리·진로. ★ 직업위탁학생 이수시간 유의' },
    { key: 'close', area: '마감', name: '전체 반영·마감', hint: '검증오류 해결' },
  ];
  const SELF_MEMO_MAX = 200;

  function selfShared() { return state.live && state.self.server === true; }
  function selfOf(cls, point, item) { return (((state.self.rows[cls] || {})[point]) || {})[item] || null; }
  // 우리 반 줄을 고칠 수 있나: 시트 공유 중이면 반 코드가 없는 반이거나 반 코드가 맞을 때
  function selfCanEdit(cls) {
    if (!cls || cls !== state.cls) return false;
    if (!selfShared()) return true;
    const a = state.clsAuth[cls];
    return !a || !a.set || a.valid;
  }

  async function loadSelfCheck() {
    if (!state.live) { state.self.server = null; state.self.rows = sget(LS, scope('selfcheck'), {}); return; }
    try {
      const json = await api('selfcheck');
      const rows = {};
      (json.selfcheck || []).forEach((r) => {
        const byCls = rows[r.cls] || (rows[r.cls] = {});
        const byPoint = byCls[r.point] || (byCls[r.point] = {});
        byPoint[r.item] = { state: r.state || '', at: r.at || '', srv: r.at || '' };
      });
      state.self.rows = rows;
      state.self.server = true;
    } catch (err) {
      // 13차 이하 서버: 이 브라우저에만 저장
      state.self.server = false;
      state.self.rows = sget(LS, scope('selfcheck'), {});
    }
  }

  function selfCell(cls, item, edit) {
    const x = selfOf(cls, state.self.point, item.key);
    const s = x ? x.state : '';
    const label = SUSI_LABEL[s] || '할 일';
    const busy = state.self.saving.has(`${cls}|${state.self.point}|${item.key}`);
    const mark = s === 'done' ? '✓' : s === 'na' ? '–' : '';
    if (!edit) return `<span class="st st-${s || 'todo'} ro" title="${esc(cls)} ${esc(item.name)}: ${label}" aria-label="${esc(cls)} ${esc(item.name)}: ${label}">${mark}</span>`;
    return `<button class="st st-${s || 'todo'}" data-self-item="${item.key}" aria-label="${esc(cls)} ${esc(item.name)}: ${label}" title="${esc(item.name)}: ${label}${item.hint ? ` · ${esc(item.hint)}` : ''}"${busy ? ' aria-busy="true"' : ''}>${mark}</button>`;
  }

  function renderSelf() {
    const s = state.data.settings;
    const p = SELF_POINTS.find((x) => x.key === state.self.point) || SELF_POINTS[0];
    const where = selfShared() ? '학년 시트 「생기부 점검」 탭(학년 코드를 아는 선생님이 볼 수 있음)'
      : state.live && state.self.server === false ? '서버(Apps Script)가 아직 14차가 아니라 이 브라우저에만 저장' : '이 브라우저에만 저장';
    const a = state.cls ? state.clsAuth[state.cls] : null;
    const lock = selfShared() && a && a.set && !a.valid
      ? `<p class="notice warn"><span>🔑 ${esc(state.cls)}은 반 코드가 정해져 있어, 우리 반 코드를 넣어야 고칠 수 있습니다. <button class="btn" data-open-settings>반 코드 넣기</button></span></p>` : '';
    const rows = s.classes.map((cls) => {
      const edit = selfCanEdit(cls);
      let d = 0;
      let need = 0;
      SELF_ITEMS.forEach((it) => { const x = selfOf(cls, p.key, it.key); if (!x || x.state !== 'na') need++; if (x && x.state === 'done') d++; });
      const memo = (selfOf(cls, p.key, 'memo') || {}).state || '';
      return `<tr class="${cls === state.cls ? 'mine' : ''}${need && d === need ? ' all' : ''}">
        <th scope="row" class="no">${esc(cls)}</th>
        <td class="pg"><small>${d}/${need}</small></td>
        ${SELF_ITEMS.map((it) => `<td class="stc">${selfCell(cls, it, edit)}</td>`).join('')}
        <td class="memo-c">${edit ? `<input class="self-memo" data-self-memo maxlength="${SELF_MEMO_MAX}" value="${esc(memo)}" placeholder="예: 위탁반영 후 마감" aria-label="${esc(cls)} 메모">` : `<small>${esc(memo)}</small>`}</td></tr>`;
    }).join('');
    const areas = [];
    SELF_ITEMS.forEach((it) => { const last = areas[areas.length - 1]; if (last && last.name === it.area) last.n++; else areas.push({ name: it.area, n: 1 }); });
    views.self.innerHTML = `${head('업무 · 생기부', '생기부 자체점검', '반마다 생활기록부 점검 항목을 시점별로 체크합니다. 칸을 누르면 할 일 → ✓ 완료 → – 해당 없음 순으로 바뀝니다. 다른 반 줄은 보기만 됩니다.')}
      <p class="notice susi-privacy"><span>🔒 저장 위치: ${where}. 학생 정보는 들어가지 않습니다.${state.cls ? '' : ' 왼쪽 아래에서 우리 반을 고르면 그 줄을 고칠 수 있습니다.'}</span></p>
      ${lock}
      <div class="seg self-points" role="group" aria-label="점검 시점">${SELF_POINTS.map((x) => `<button data-self-point="${x.key}" aria-pressed="${x.key === p.key}">${esc(x.name)}<small> · ${esc(x.sub)}</small></button>`).join('')}</div>
      <p class="muted small self-note">★ ${esc(p.note)}</p>
      <section class="card susi-card">
        <div class="susi-scroll"><table class="susi-table self-table">
          <thead><tr class="grp"><th colspan="2"></th>${areas.map((x) => `<th scope="colgroup" colspan="${x.n}">${esc(x.name)}</th>`).join('')}<th></th></tr>
            <tr><th scope="col">반</th><th scope="col">진행</th>${SELF_ITEMS.map((it) => `<th scope="col" class="sth" title="${esc(it.name)}${it.hint ? ` · ${esc(it.hint)}` : ''}">${esc(it.name)}${it.hint && /★/.test(it.hint) ? ' <span class="star">★</span>' : ''}</th>`).join('')}<th scope="col">메모</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </section>
      <details class="card card-pad self-guide"><summary>항목별 주의 (원래 시트에 적힌 것)</summary>
        <ul>${SELF_ITEMS.filter((it) => it.hint).map((it) => `<li><b>${esc(it.area)} · ${esc(it.name)}</b> — ${esc(it.hint)}</li>`).join('')}</ul>
        <p class="muted small">관련 지침: 출결 특이사항 기재 지침, 행동특성 작성 지침, 위탁교육 업무(직업위탁 이수시간).</p>
      </details>`;
  }
  function renderSelfKeep() { if (state.view === 'self') keepFocus(views.self, renderSelf); }

  // 칸 하나 저장(우리 반 학생 진행과 같은 방식: 시트 공유 중이면 서버, 아니면 이 브라우저)
  async function saveSelf(item, value) {
    const cls = state.cls;
    if (!selfCanEdit(cls)) return;
    const point = state.self.point;
    const id = `${cls}|${point}|${item}`;
    if (state.self.saving.has(id)) return;
    const byCls = state.self.rows[cls] || (state.self.rows[cls] = {});
    const byPoint = byCls[point] || (byCls[point] = {});
    const cur = byPoint[item] || { state: '', at: '', srv: '' };
    if (!selfShared()) {
      byPoint[item] = { state: value, at: new Date().toISOString() };
      sset(LS, scope('selfcheck'), state.self.rows);
      renderSelfKeep();
      return;
    }
    byPoint[item] = Object.assign({}, cur, { state: value });
    state.self.saving.add(id);
    renderSelfKeep();
    try {
      const res = await api('selfcheckSave', { cls, point, item, state: value, prevAt: cur.srv || '' });
      byPoint[item] = { state: res.entry.state, at: res.entry.at, srv: res.entry.at };
    } catch (err) {
      if (err.conflict && err.entry) {
        byPoint[item] = { state: err.entry.state, at: err.entry.at, srv: err.entry.at };
        toast('다른 화면에서 먼저 고친 칸이라 최신 값으로 바꿨습니다. 다시 눌러 주세요.');
      } else {
        byPoint[item] = cur;
        toast(`저장하지 못했습니다: ${err.message}`);
      }
    } finally {
      state.self.saving.delete(id);
      renderSelfKeep();
    }
  }
  views.self.addEventListener('click', (ev) => {
    const pt = ev.target.closest('[data-self-point]');
    if (pt) { state.self.point = pt.dataset.selfPoint; renderSelfKeep(); return; }
    const it = ev.target.closest('[data-self-item]');
    if (it) {
      const x = selfOf(state.cls, state.self.point, it.dataset.selfItem);
      saveSelf(it.dataset.selfItem, SUSI_NEXT[(x && x.state) || '']);
    }
  });
  // 메모는 칸을 벗어날 때(change) 저장한다
  views.self.addEventListener('change', (ev) => {
    if (!ev.target.matches('[data-self-memo]')) return;
    saveSelf('memo', ev.target.value.trim().slice(0, SELF_MEMO_MAX));
  });

  // ───────── 관리자(14차): 월별 업무·일정·월별 요약을 사이트에서 고친다
  // 학년 코드로 시트를 연결한 뒤, 시트 「설정」 탭의 「관리자 코드」가 맞아야 한다. 관리자 코드는 이 탭(sessionStorage)에만 둔다
  const ADMIN_CODE_KEY = `hr:v1:admincode:${BACKEND}`;
  state.admin.code = sget(SS, ADMIN_CODE_KEY, '');
  if (MONTHS.includes(state.month)) state.admin.month = state.month;
  const ADMIN_KINDS = [
    { key: 'tasks', name: '월별 업무' },
    { key: 'events', name: '일정' },
    { key: 'months', name: '월별 요약' },
  ];
  const ADMIN_TASK_MONTHS = MONTHS.concat(['매월']);
  function adminMonthName(m) { return m === '준비' ? '학기 전(준비)' : m === '매월' ? '매월 반복' : `${m}월`; }
  function nextTaskId(month) {
    const prefix = month === '준비' ? 'p-' : month === '매월' ? 'r-' : `m${String(month).padStart(2, '0')}-`;
    let n = 0;
    state.data.tasks.forEach((t) => { if (t.id.startsWith(prefix)) n = Math.max(n, Number(t.id.slice(prefix.length)) || 0); });
    return `${prefix}${String(n + 1).padStart(2, '0')}`;
  }
  function adminKeyOf(kind, x) { return kind === 'months' ? x.month : x.id; }

  async function adminLogin(code, loud) {
    const a = state.admin;
    a.busy = true;
    renderAdminKeep();
    try {
      await api('adminCheck', { adminCode: code });
      a.code = code;
      a.valid = true;
      sset(SS, ADMIN_CODE_KEY, code);
      if (loud) toast('관리자 코드를 확인했습니다.');
    } catch (err) {
      a.valid = false;
      a.code = '';
      sdel(SS, ADMIN_CODE_KEY);
      if (loud) toast(err.message);
    } finally {
      a.busy = false;
      a.checked = true;
      renderAdminKeep();
    }
  }
  function adminLogout() {
    Object.assign(state.admin, { code: '', valid: false, edit: '' });
    sdel(SS, ADMIN_CODE_KEY);
    renderAdminKeep();
  }

  function adminField(label, input, hint) {
    return `<label class="adm-f"><span>${label}</span>${input}${hint ? `<small>${hint}</small>` : ''}</label>`;
  }
  function adminForm(kind, x, isNew) {
    const v = (k) => esc(x[k] == null ? '' : x[k]);
    const keyRo = isNew ? '' : ' readonly';
    let f = '';
    if (kind === 'tasks') {
      const cats = Object.keys(CAT_COLORS);
      f = `<div class="adm-grid">
        ${adminField('ID', `<input name="id" value="${v('id')}" required maxlength="40" pattern="[A-Za-z0-9_\\-]+"${keyRo}>`, isNew ? '자동으로 붙인 번호. 필요하면 바꿔도 됩니다' : '체크 기록과 이어져 있어 바꿀 수 없습니다')}
        ${adminField('월', `<select name="month">${ADMIN_TASK_MONTHS.map((m) => `<option value="${m}"${m === x.month ? ' selected' : ''}>${adminMonthName(m)}</option>`).join('')}</select>`)}
        ${adminField('분류', `<input name="cat" value="${v('cat')}" list="admCats" maxlength="200"><datalist id="admCats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`)}
        ${adminField('시기', `<input name="when" value="${v('when')}" maxlength="200" placeholder="예: 5월 중, 3월 말">`)}
        ${adminField('기한', `<input name="due" type="date" value="${v('due')}">`, '지나면 「기한 지남」으로 표시')}
        ${adminField('자료', `<input name="links" value="${esc((x.links || []).join(','))}" maxlength="200" placeholder="예: adiga,principal">`, '자료실 ID, 쉼표로 여러 개')}
      </div>
      ${adminField('업무', `<input name="title" value="${v('title')}" required maxlength="200">`)}
      ${adminField('세부 내용', `<textarea name="detail" rows="4" maxlength="2000">${v('detail')}</textarea>`)}
      ${adminField('비고', `<input name="note" value="${v('note')}" maxlength="500">`, '업무를 펼치면 아래에 작게 보입니다')}
      <label class="adm-star"><input type="checkbox" name="star"${x.star ? ' checked' : ''}> ★ 꼭 챙길 업무</label>`;
    } else if (kind === 'events') {
      const types = [...new Set(state.data.events.map((e) => e.type).filter(Boolean))];
      f = `<div class="adm-grid">
        ${adminField('ID', `<input name="id" value="${v('id')}" required maxlength="40" pattern="[A-Za-z0-9_\\-]+"${keyRo}>`)}
        ${adminField('시작일', `<input name="date" type="date" value="${v('date')}" required>`)}
        ${adminField('종료일', `<input name="end" type="date" value="${v('end')}">`, '하루짜리면 비워 둡니다')}
        ${adminField('시각', `<input name="time" type="time" value="${v('time')}">`)}
        ${adminField('구분', `<input name="type" value="${v('type')}" list="admTypes" maxlength="200"><datalist id="admTypes">${types.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`)}
      </div>
      ${adminField('일정', `<input name="title" value="${v('title')}" required maxlength="200">`)}
      ${adminField('비고', `<input name="note" value="${v('note')}" maxlength="500">`)}
      <label class="adm-star"><input type="checkbox" name="star"${x.star ? ' checked' : ''}> ★ 주요 일정</label>`;
    } else {
      f = `${adminField('월', `<input name="month" value="${v('month')}" readonly>`)}
      ${adminField('제목', `<input name="title" value="${v('title')}" required maxlength="200">`)}
      ${adminField('핵심', `<textarea name="focus" rows="3" maxlength="500">${v('focus')}</textarea>`)}`;
    }
    const busy = state.admin.busy ? ' aria-busy="true" disabled' : '';
    return `<form class="adm-form card card-pad" data-admin-form data-new="${isNew ? 1 : 0}">
      <p class="adm-form-t">${isNew ? '새로 추가' : '고치기'}</p>${f}
      <p class="susi-btns"><button class="btn dark" type="submit"${busy}>시트에 저장</button><button class="btn" type="button" data-admin-act="cancel">취소</button></p>
    </form>`;
  }
  function adminList(kind) {
    const a = state.admin;
    let list;
    if (kind === 'tasks') list = state.data.tasks.filter((t) => t.month === a.month);
    else if (kind === 'events') list = state.data.events;
    else list = MONTHS.map((m) => state.data.months.find((x) => x.month === m) || { month: m, title: '', focus: '', missing: true });
    const row = (x) => {
      const key = adminKeyOf(kind, x);
      if (a.edit === key) return `<li class="adm-editing">${adminForm(kind, x, !!x.missing)}</li>`;
      let main;
      if (kind === 'tasks') main = `<span class="adm-when">${esc(x.when)}</span><b>${x.star ? '<span class="star">★</span> ' : ''}${esc(x.title)}</b><small>${esc(x.cat)} · ${esc(x.id)}</small>`;
      else if (kind === 'events') main = `<span class="adm-when">${esc(x.date)}${x.end ? ` ~ ${esc(x.end)}` : ''}${x.time ? ` ${esc(x.time)}` : ''}</span><b>${x.star ? '<span class="star">★</span> ' : ''}${esc(x.title)}</b><small>${esc(x.type)}${x.id ? ` · ${esc(x.id)}` : ''}</small>`;
      else main = `<span class="adm-when">${adminMonthName(x.month)}</span><b>${x.missing ? '<span class="muted">(비어 있음)</span>' : esc(x.title)}</b><small>${esc(x.focus)}</small>`;
      const del = kind === 'months' || (kind === 'events' && !x.id) ? '' : `<button class="btn" data-admin-del="${esc(key)}">삭제</button>`;
      return `<li><div class="adm-main">${main}</div><div class="adm-btns"><button class="btn" data-admin-edit="${esc(key)}">${x.missing ? '쓰기' : '수정'}</button>${del}</div></li>`;
    };
    return `<ul class="adm-list">${list.map(row).join('') || '<li class="muted">항목이 없습니다.</li>'}</ul>`;
  }
  function renderAdmin() {
    const a = state.admin;
    const intro = head('관리', '관리자', '월별 업무, 일정, 월별 요약을 사이트에서 바로 추가·수정·삭제합니다. 고친 내용은 학년 시트에 저장되어 모든 선생님 화면에 보입니다(다른 화면은 새로고침하면 반영).');
    let body;
    if (!state.live && !SCRIPT_URL) body = '<p class="notice warn"><span>시트가 연결되지 않은 사이트라 고칠 수 없습니다.</span></p>';
    else if (!state.live) body = '<p class="notice warn"><span>먼저 학년 코드로 시트를 연결해 주세요. <button class="btn dark" data-open-settings>시트 연결</button></span></p>';
    else if (!a.valid) {
      if (a.code && !a.checked && !a.busy) adminLogin(a.code, false);
      body = `<form class="card card-pad adm-login" data-admin-login>
        ${adminField('관리자 코드', `<input type="password" name="adminCode" autocomplete="off" required${a.busy ? ' disabled' : ''}>`, '시트 「설정」 탭의 「관리자 코드」 줄에 적은 값입니다. 이 탭을 닫으면 다시 넣어야 합니다.')}
        <p class="susi-btns"><button class="btn dark" type="submit"${a.busy ? ' aria-busy="true" disabled' : ''}>확인</button></p>
      </form>`;
    } else {
      const k = a.kind;
      const monthSeg = k === 'tasks'
        ? `<div class="seg adm-months" role="group" aria-label="월 고르기">${ADMIN_TASK_MONTHS.map((m) => `<button data-admin-month="${m}" aria-pressed="${m === a.month}">${m === '준비' ? '준비' : m === '매월' ? '매월' : `${m}월`}</button>`).join('')}</div>` : '';
      const isNewOpen = a.edit === '__new';
      const blank = k === 'tasks' ? { id: nextTaskId(a.month), month: a.month, cat: '', star: false, links: [] }
        : { id: `ev-${Date.now().toString(36)}`, date: '', star: false };
      body = `<p class="notice"><span>🔑 관리자 모드입니다. <button class="btn" data-admin-act="logout">관리자 나가기</button></span></p>
        <div class="seg adm-kinds" role="group" aria-label="고칠 내용">${ADMIN_KINDS.map((x) => `<button data-admin-kind="${x.key}" aria-pressed="${x.key === k}">${x.name}</button>`).join('')}</div>
        ${monthSeg}
        ${k !== 'months' ? `<p>${isNewOpen ? '' : `<button class="btn dark" data-admin-act="new">＋ ${k === 'tasks' ? `${adminMonthName(a.month)} 업무` : '일정'} 추가</button>`}</p>` : ''}
        ${isNewOpen ? adminForm(k, blank, true) : ''}
        ${adminList(k)}`;
    }
    views.admin.innerHTML = intro + body;
  }
  function renderAdminKeep() { if (state.view === 'admin') keepFocus(views.admin, renderAdmin); }

  function adminReadForm(form, kind) {
    const fd = new FormData(form);
    const item = {};
    fd.forEach((val, key) => { item[key] = String(val).trim(); });
    if (kind !== 'months') item.star = !!form.querySelector('[name="star"]:checked');
    return item;
  }
  // 저장에 성공하면 화면의 데이터도 바로 고친다(시트를 다시 받지 않아도 되게)
  function adminApply(kind, item, isNew) {
    const d = state.data;
    if (kind === 'tasks') {
      const t = normalize({ tasks: [item] }).tasks[0];
      const i = d.tasks.findIndex((x) => x.id === t.id);
      if (i >= 0) d.tasks[i] = t;
      else {
        let at = -1;
        d.tasks.forEach((x, j) => { if (x.month === t.month) at = j; });
        d.tasks.splice(at >= 0 ? at + 1 : d.tasks.length, 0, t);
      }
    } else if (kind === 'events') {
      const e = normalize({ events: [item] }).events[0];
      const i = d.events.findIndex((x) => x.id === e.id);
      if (i >= 0) d.events[i] = e; else d.events.push(e);
      d.events.sort((a, b) => a.date.localeCompare(b.date));
    } else {
      const m = normalize({ months: [item] }).months[0];
      const i = d.months.findIndex((x) => x.month === m.month);
      if (i >= 0) d.months[i] = m; else d.months.push(m);
    }
  }
  async function adminSave(kind, item, isNew) {
    const a = state.admin;
    if (a.busy) return false;
    a.busy = true;
    renderAdminKeep();
    try {
      const res = await api('adminSave', { kind, item, isNew, adminCode: a.code });
      adminApply(kind, res.item || item, isNew);
      if (kind === 'tasks') a.month = (res.item || item).month;
      a.edit = '';
      toast('시트에 저장했습니다.');
      return true;
    } catch (err) {
      toast(`저장하지 못했습니다: ${err.message}`);
      if (/관리자 코드/.test(err.message)) adminLogout();
      return false;
    } finally {
      a.busy = false;
      renderAdminKeep();
    }
  }
  async function adminDelete(kind, key) {
    const a = state.admin;
    const list = kind === 'tasks' ? state.data.tasks : state.data.events;
    const x = list.find((y) => y.id === key);
    if (!x || a.busy) return false;
    if (!window.confirm(`「${x.title}」(${key})을 시트에서 지웁니다. 되돌릴 수 없습니다. 계속할까요?`)) return false;
    a.busy = true;
    try {
      await api('adminDelete', { kind, key, adminCode: a.code });
      const i = list.indexOf(x);
      if (i >= 0) list.splice(i, 1);
      toast('지웠습니다.');
      return true;
    } catch (err) {
      toast(`지우지 못했습니다: ${err.message}`);
      return false;
    } finally {
      a.busy = false;
      renderAdminKeep();
    }
  }
  views.admin.addEventListener('click', (ev) => {
    const a = state.admin;
    const b = ev.target.closest('[data-admin-kind],[data-admin-month],[data-admin-edit],[data-admin-del],[data-admin-act]');
    if (!b) return;
    if (b.dataset.adminKind) { a.kind = b.dataset.adminKind; a.edit = ''; }
    else if (b.dataset.adminMonth) { a.month = b.dataset.adminMonth; a.edit = ''; }
    else if (b.dataset.adminEdit) a.edit = b.dataset.adminEdit;
    else if (b.dataset.adminDel) { adminDelete(a.kind, b.dataset.adminDel); return; }
    else if (b.dataset.adminAct === 'new') a.edit = '__new';
    else if (b.dataset.adminAct === 'cancel') a.edit = '';
    else if (b.dataset.adminAct === 'logout') { adminLogout(); return; }
    renderAdminKeep();
    const first = views.admin.querySelector('[data-admin-form] input:not([readonly]), [data-admin-form] textarea');
    if (first && a.edit) first.focus();
  });
  views.admin.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = ev.target;
    if (f.matches('[data-admin-login]')) { adminLogin(f.adminCode.value.trim(), true); return; }
    if (f.matches('[data-admin-form]')) adminSave(state.admin.kind, adminReadForm(f, state.admin.kind), f.dataset.new === '1');
  });

  // ───────── 내신 9↔5 변환

  const CONV_NOTICE = '이 결과는 과거 표본을 이용한 상담 참고용 추정값입니다. 대학의 공식 환산점수·합격선·합격 가능성을 뜻하지 않습니다. 평균등급만으로 개인의 5등급 성적이나 석차백분위를 정확히 환산할 수 없습니다. 실제 지원 판단은 해당 대학의 반영 과목·학점·성취도·환산 방식으로 확인하세요.';
  function convTable(dir) { return dir === '9to5' ? window.GRADE_9TO5 : window.GRADE_5TO9; }
  // 표의 이웃한 두 줄 사이를 직선으로 보간한다. 반환: [상, 평균, 하]
  function convert(dir, x) {
    const t = convTable(dir);
    if (!t || !t.length || !isFinite(x)) return null;
    if (x < t[0][0] || x > t[t.length - 1][0]) return null;
    for (let i = 0; i < t.length - 1; i++) {
      const a = t[i]; const b = t[i + 1];
      if (x >= a[0] && x <= b[0]) {
        const k = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
        return [1, 2, 3].map((j) => a[j] + k * (b[j] - a[j]));
      }
    }
    const last = t[t.length - 1];
    return [last[1], last[2], last[3]];
  }
  // 제도상 등급별 누적 비율 막대(개인 위치 표시는 하지 않는다)
  function scaleHtml(cuts, label) {
    const n = cuts.length;
    const parts = cuts.map((c, i) => {
      const w = c - (i ? cuts[i - 1] : 0);
      const a = Math.round(78 - (i / (n - 1)) * 70);
      return `<div style="width:${w}%;--a:${a}%" class="${a > 45 ? 'dark' : 'light'}" title="${i + 1}등급: 누적 ${c}%">${w >= 6 ? i + 1 : ''}</div>`;
    }).join('');
    return `<div class="scale-row"><span>${label}</span><div class="scale" role="img" aria-label="${label} 누적 비율 ${cuts.join(', ')}%">${parts}</div></div>`;
  }

  // 한 개 바꾸기의 결과 부분. 입력할 때는 이 부분만 바꾼다(입력칸까지 다시 그리면 "1."처럼 쓰는 중인 소수점이 지워진다)
  function convOutHtml(out, to) {
    return `<b>${out ? fix2(out[1]) : '–'}</b><span>${to}등급 '평균' 열 값 (참고 추정)</span>`;
  }
  function convDetailHtml(out, from) {
    return out ? `<div class="conv-range" aria-label="원 자료의 상·평균·하 열 값">
            <div><small>상 (원 자료 표기)</small><strong>${fix2(out[0])}</strong></div>
            <div><small>평균 (원 자료 표기)</small><strong>${fix2(out[1])}</strong></div>
            <div><small>하 (원 자료 표기)</small><strong>${fix2(out[2])}</strong></div>
          </div>
          <p class="muted small" style="margin:8px 0 0">상·평균·하가 정확히 어떤 통계값인지는 원 자료 연구보고서로 아직 확인하지 못했습니다(검증 대기). 개인별 예측 범위나 유불리로 해석하지 마세요.</p>`
      : `<p class="notice" style="margin-top:14px">1~${from} 사이의 값을 넣어 주세요.</p>`;
  }
  function renderConvResult() {
    const c = state.conv;
    const from = c.dir === '9to5' ? 9 : 5;
    const to = c.dir === '9to5' ? 5 : 9;
    const out = convert(c.dir, parseFloat(c.value));
    const o = $('#convOut');
    const d = $('#convDetail');
    if (!o || !d) { renderConv(); return; }
    o.innerHTML = convOutHtml(out, to);
    d.innerHTML = convDetailHtml(out, from);
  }

  function renderConv() {
    const c = state.conv;
    const from = c.dir === '9to5' ? 9 : 5;
    const to = c.dir === '9to5' ? 5 : 9;
    const x = parseFloat(c.value);
    const out = convert(c.dir, x);
    const cuts = window.GRADE_CUTS;

    // 5등급 경계(누적 %)가 9등급의 몇 등급 어디쯤에 걸리는지 말로 나타낸다
    const where = (cut) => {
      const g = cuts.nine.findIndex((v) => v >= cut);
      const prev = g ? cuts.nine[g - 1] : 0;
      const f = (cut - prev) / (cuts.nine[g] - prev);
      const part = f >= 0.95 ? '끝' : f >= 0.6 ? '대부분' : f >= 0.35 ? '중간' : '앞부분';
      return `${g + 1}등급 ${part}까지`;
    };
    const cutRows = [1, 2, 3, 4, 5].map((g) => {
      const five = cuts.five[g - 1];
      return `<tr><td>${g}등급</td><td>상위 ${five}%</td><td>${(five - (g > 1 ? cuts.five[g - 2] : 0))}%</td><td>9등급 ${where(five)}</td></tr>`;
    }).join('');

    views.conv.innerHTML = `
      ${head('도구 · 2028 대입', '내신 9등급 ↔ 5등급 참고 변환',
        '대학이 공개한 9등급 입결이나 학교의 지난 진학 자료를 5등급 기준으로 대략 가늠해 보는 상담 참고 도구입니다. 개인의 합격 여부를 판단하는 도구가 아닙니다.')}
      <div class="conv-grid">
        <section class="card card-pad">
          <h2>한 개 바꾸기</h2>
          <p class="sub">대진대 입학팀 표본 연구의 변환표를 0.1(5등급은 0.05) 간격 사이에서 직선으로 이어 계산합니다.</p>
          <div class="seg" role="group" aria-label="변환 방향">
            <button data-dir="9to5" aria-pressed="${c.dir === '9to5'}">9등급 → 5등급</button>
            <button data-dir="5to9" aria-pressed="${c.dir === '5to9'}">5등급 → 9등급</button>
          </div>
          ${c.dir === '5to9' ? '<p class="muted small" style="margin:8px 0 0">5→9 표는 9→5 표를 거꾸로 계산한 것이 아니라 원 자료에 따로 실린 표입니다. 두 방향을 이어 계산하면 처음 값으로 돌아오지 않을 수 있습니다.</p>' : ''}
          <div class="conv-input">
            <label class="sr-only" for="convValue">${from}등급 평균 (1~${from})</label>
            <input id="convValue" type="number" inputmode="decimal" step="0.01" min="1" max="${from}" value="${esc(c.value)}">
            <span class="arrow" aria-hidden="true">→</span>
            <div class="conv-out" id="convOut" aria-live="polite">${convOutHtml(out, to)}</div>
          </div>
          <p class="notice warn" style="margin-top:12px"><span>${CONV_NOTICE}</span></p>
          <div id="convDetail">${convDetailHtml(out, from)}</div>
        </section>
        <section class="card card-pad">
          <h2>제도상 등급 비율</h2>
          <p class="sub">상대평가 등급별 누적 비율입니다. 평균등급을 이 막대 위의 위치(백분위)로 바꿀 수는 없습니다.</p>
          <div class="scale-wrap">
            ${scaleHtml(cuts.nine, '9등급')}
            ${scaleHtml(cuts.five, '5등급')}
            <div class="ticks" aria-hidden="true">${[0, 25, 50, 75, 100].map((t) => `<span style="left:${t}%">${t}%</span>`).join('')}</div>
          </div>
          <table class="cuts"><thead><tr><th scope="col">5등급</th><th scope="col">누적</th><th scope="col">비율</th><th scope="col">9등급 경계로 보면</th></tr></thead><tbody>${cutRows}</tbody></table>
        </section>
      </div>
      <section class="card card-pad bulk" style="margin-bottom:16px">
        <h2>입결 표 한꺼번에 바꾸기</h2>
        <p class="sub">엑셀·구글 시트에서 복사한 표(탭 구분) 또는 CSV(쉼표 구분, 큰따옴표 지원)를 붙여 넣으세요. 입력 척도: <b>${from}등급 평균(1~${from})</b>. 결과에 ${to}등급 상·평균·하 열이 붙습니다.</p>
        <label class="sr-only" for="bulkInput">변환할 표</label>
        <textarea id="bulkInput" placeholder="예)\n대학\t학과\t입결(9등급)\t모집인원\n○○대\t간호학과\t2.31\t3\n○○대\t컴퓨터공학과\t3.4\t5">${esc(c.bulk)}</textarea>
        <div class="toolbar" style="margin:10px 0 0">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <label for="bulkCol" class="muted" style="font-size:13px">바꿀 열</label>
            <select id="bulkCol" class="select"></select>
          </div>
          <div class="right">
            <button class="btn" data-act="sample">예시 넣기</button>
            <button class="btn" data-act="clear">지우기</button>
            <button class="btn dark" data-act="copy" id="bulkCopy">결과 복사</button>
          </div>
        </div>
        <div id="bulkOut" aria-live="polite"></div>
      </section>
      <details class="card full-table">
        <summary>전체 변환표 보기</summary>
        <div class="two">
          <div><p class="overline">9등급 → 5등급</p><div class="mini-wrap">${miniTable(window.GRADE_9TO5, '9등급', 10)}</div></div>
          <div><p class="overline">5등급 → 9등급</p><div class="mini-wrap">${miniTable(window.GRADE_5TO9, '5등급', 20)}</div></div>
        </div>
      </details>
      <p class="muted" style="font-size:12px;margin-top:14px">출처: ${esc(window.GRADE_SOURCE || '')}. 원점수 기반 중간석차 백분위로 재산출한 표본 추정치입니다. 원 자료의 일부 구간은 값의 순서가 뒤바뀌어 있으며 임의로 고치지 않았습니다. 사진 자료를 옮겨 적은 것으로, 원본과의 전체 대조는 검증 대기 상태입니다.</p>`;
    renderBulk();
  }

  function miniTable(rows, label, band) {
    return `<table class="mini"><thead><tr><th scope="col">${label}</th><th scope="col">상</th><th scope="col">평균</th><th scope="col">하</th></tr></thead><tbody>${
      rows.map((r, i) => `<tr class="${i && i % band === 0 ? 'band' : ''}"><td>${r[0]}</td><td>${fix2(r[1])}</td><td>${fix2(r[2])}</td><td>${fix2(r[3])}</td></tr>`).join('')
    }</tbody></table>`;
  }

  // 탭이 있으면 TSV, 아니면 CSV로 읽는다. 큰따옴표로 감싼 칸(쉼표·줄바꿈·"" 포함)을 지원한다
  function parseTable(text) {
    const delim = text.includes('\t') ? '\t' : ',';
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = ''; rows.push(row); row = [];
      } else cell += ch;
    }
    row.push(cell); rows.push(row);
    return rows.map((r) => r.map((s) => s.trim())).filter((r) => r.some((s) => s !== ''));
  }
  // 칸 전체가 숫자일 때만 등급으로 본다 ("입결(9등급)" 같은 머리글은 제외)
  function numIn(v, max) {
    if (!/^\s*\d+(\.\d+)?\s*$/.test(String(v))) return null;
    const n = parseFloat(v);
    return n >= 1 && n <= max ? n : null;
  }
  const COL_YES = /(입결|등급|내신|컷|cut|평균|성적|환산)/i;
  const COL_NO = /(모집|인원|경쟁|률|명|번호|순위|충원|예비|학번|연도|년도|학년도)/;
  // 머리글로 입결 열을 고른다. 애매하면 고르지 않고(-1) 직접 고르게 한다
  function pickColumn(rows, width, max, header) {
    const cands = [];
    for (let i = 0; i < width; i++) {
      const body = header ? rows.slice(1) : rows;
      if (body.some((r) => numIn(r[i] || '', max) != null)) cands.push(i);
    }
    if (header) {
      const yes = cands.filter((i) => COL_YES.test(header[i] || '') && !COL_NO.test(header[i] || ''));
      return yes.length === 1 ? { col: yes[0], why: 'header' } : { col: -1, why: yes.length ? 'many' : 'none' };
    }
    return cands.length === 1 ? { col: cands[0], why: 'only' } : { col: -1, why: cands.length ? 'noheader' : 'none' };
  }
  // 스프레드시트에 다시 붙일 때 수식으로 실행되지 않게 = + - @ 로 시작하는 글자 칸 앞에 ' 를 붙인다(숫자는 그대로)
  function cellOut(v) { return /^[=+\-@]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : v; }

  function renderBulk() {
    const c = state.conv;
    const max = c.dir === '9to5' ? 9 : 5;
    const to = c.dir === '9to5' ? '5등급' : '9등급';
    const sel = $('#bulkCol');
    const box = $('#bulkOut');
    const copyBtn = $('#bulkCopy');
    const raw = c.bulk.trim() ? parseTable(c.bulk) : [];
    const width = Math.max(0, ...raw.map((r) => r.length));
    const rows = raw.map((r) => r.concat(Array(width - r.length).fill(''))); // 표시와 복사가 같은 칸 수를 쓴다
    state.conv.result = null;
    copyBtn.disabled = true;
    if (!rows.length) {
      sel.innerHTML = '<option value="-1">표를 붙여 넣으면 고를 수 있어요</option>';
      sel.disabled = true;
      box.innerHTML = '';
      return;
    }
    const firstNumeric = rows[0].some((v) => numIn(v, max) != null);
    const header = !firstNumeric && rows.length > 1 ? rows[0] : null;
    const auto = pickColumn(rows, width, max, header);
    const col = c.col >= 0 && c.col < width ? c.col : auto.col;
    sel.disabled = false;
    sel.innerHTML = '<option value="-1">— 열을 고르세요 —</option>' + Array.from({ length: width }, (_, i) =>
      `<option value="${i}" ${i === col ? 'selected' : ''}>${String.fromCharCode(65 + i)}열${header && header[i] ? ' · ' + esc(header[i]) : ''}</option>`).join('');
    if (col < 0) {
      const why = { many: '입결로 보이는 열이 여러 개입니다.', none: `머리글에서 입결 열을 찾지 못했습니다(1~${max} 숫자 열이 없거나 모집인원·경쟁률 같은 열만 있음).`, noheader: '머리글이 없고 숫자 열이 여러 개입니다.' }[auto.why] || '';
      box.innerHTML = `<p class="notice warn" style="margin-top:12px"><span>${why} 잘못 바꾸지 않도록 자동으로 고르지 않았습니다. 위 「바꿀 열」에서 입결 열을 직접 골라 주세요.</span></p>`;
      return;
    }
    const outRows = rows.map((r, i) => {
      if (i === 0 && header) return { cells: r, add: [`${to}(상)·참고 추정`, `${to}(평균)·참고 추정`, `${to}(하)·참고 추정`], head: true };
      const v = numIn(r[col] || '', max);
      const res = v == null ? null : convert(c.dir, v);
      return { cells: r, add: res ? res.map(fix2) : ['', '', ''] };
    });
    const body = outRows.filter((r) => !r.head);
    const converted = body.filter((r) => r.add[1]).length;
    const samples = body.map((r) => r.cells[col]).filter(Boolean).slice(0, 3).join(', ');
    state.conv.result = { rows: outRows, source: window.GRADE_SOURCE || '' };
    copyBtn.disabled = !converted;
    box.innerHTML = `<p class="result-meta" style="margin-top:12px"><span>변환 열: <b>${String.fromCharCode(65 + col)}열${header && header[col] ? ` 「${esc(header[col])}」` : ''}</b> · 예: ${esc(samples)} · ${converted}줄 변환${body.length - converted ? `, 1~${max} 숫자가 아닌 ${body.length - converted}줄은 비워 둠` : ''}${auto.why === 'only' && c.col < 0 ? ' · 머리글이 없어 하나뿐인 숫자 열을 골랐습니다. 맞는지 확인하세요' : ''}</span></p>
      <div class="bulk-out"><table>${outRows.map((r) => `<tr>${r.cells.map((v, j) => r.head ? `<th scope="col">${esc(v)}</th>` : `<td class="${j === col ? 'num' : ''}">${esc(v)}</td>`).join('')}${
        r.add.map((v) => r.head ? `<th scope="col">${esc(v)}</th>` : `<td class="num new">${esc(v)}</td>`).join('')}</tr>`).join('')}</table></div>
      <p class="muted small" style="margin:8px 0 0">복사 결과 마지막 줄에 출처와 '참고 추정' 안내가 함께 들어갑니다.</p>`;
  }

  views.conv.addEventListener('click', async (ev) => {
    const d = ev.target.closest('[data-dir]');
    if (d) { state.conv.dir = d.dataset.dir; state.conv.value = d.dataset.dir === '9to5' ? '2.8' : '1.8'; state.conv.col = -1; keepFocus(views.conv, renderConv); return; }
    const act = ev.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'sample') {
      state.conv.bulk = state.conv.dir === '9to5'
        ? '대학\t학과\t전형\t입결(9등급)\t모집인원\n○○대\t간호학과\t학생부교과\t2.31\t3\n○○대\t컴퓨터공학과\t학생부종합\t3.4\t5\n△△대\t경영학과\t학생부교과\t4.12\t8\n△△대\t기계공학과\t학생부종합\t5.05\t4'
        : '학생\t5등급 평균\nA\t1.62\nB\t2.35\nC\t3.1';
      state.conv.col = -1;
      keepFocus(views.conv, renderConv);
    } else if (act.dataset.act === 'clear') {
      state.conv.bulk = ''; state.conv.col = -1; state.conv.result = null;
      keepFocus(views.conv, renderConv);
    } else if (act.dataset.act === 'copy') {
      const r = state.conv.result;
      if (!r || !r.rows.length) { toast('복사할 결과가 없습니다.'); return; }
      const lines = r.rows.map((row) => row.cells.concat(row.add).map(cellOut).join('\t'));
      lines.push(`출처: ${r.source} · 상담 참고용 추정값이며 대학의 공식 환산·합격선이 아님`);
      try { await navigator.clipboard.writeText(lines.join('\n')); toast('복사했습니다. 엑셀이나 구글 시트에 붙여 넣으세요.'); }
      catch (e) { toast('복사하지 못했습니다. 표를 드래그해서 복사해 주세요.'); }
    }
  });
  views.conv.addEventListener('input', (ev) => {
    if (ev.target.id === 'convValue') {
      state.conv.value = ev.target.value;
      renderConvResult();
    } else if (ev.target.id === 'bulkInput') {
      state.conv.bulk = ev.target.value;
      state.conv.col = -1;
      renderBulk();
    }
  });
  views.conv.addEventListener('change', (ev) => {
    if (ev.target.id === 'bulkCol') { state.conv.col = Number(ev.target.value); renderBulk(); }
  });

  // ───────── 권장과목 확인

  // 글을 판정 항목으로 나눈다.
  //  sub: 과목 하나 / group: "(A, B 중 n과목)", "[A 또는 B]", "A/B 중 n과목 이상" 또는 {묶음} / text: 자동 판정하지 않는 조건(이유 포함)
  function parseReq(text) {
    const items = [];
    if (!text) return items;
    // 칸 전체가 "A, B 중 n과목 (이상)(이수)" 한 문장이면 통째로 묶음이다 (예: "기하, 미적분Ⅱ 중 1과목 이수")
    const whole = text.trim().match(/^([^()[\]{}]+?)\s*중\s*(\d)\s*과목(?:\s*이상)?(?:\s*이수)?$/);
    if (whole && !/또는|\//.test(whole[1])) return [makeGroup(whole[1], Number(whole[2]), whole[0])];
    const groups = [];
    const rest = text
      .replace(/[([]([^()[\]]*?)\s*중\s*(\d)\s*과목(?:\s*이상)?[)\]]/g, (_, inner, n) => {
        groups.push(makeGroup(inner, Number(n), `(${inner} 중 ${n}과목)`));
        return `§${groups.length - 1}§`;
      })
      // [A 또는 B] → 둘 중 1과목
      .replace(/\[([^[\]]+?)\]/g, (all, inner) => {
        if (!/또는/.test(inner)) return all;
        const parts = inner.split(/\s*또는\s*/);
        groups.push(makeGroup(parts.join(', '), 1, `(${parts.join(', ')} 중 1과목)`));
        return `§${groups.length - 1}§`;
      });
    splitTop(rest).forEach((tok) => {
      const t = tok.trim().replace(/^[-\s]+|[\s]+$/g, '');
      if (!t || t === '-') return;
      const g = t.match(/^§(\d+)§$/);
      if (g) { items.push(groups[Number(g[1])]); return; }
      // A 또는 B
      if (/^[^()[\]]+\s또는\s[^()[\]]+$/.test(t)) {
        const parts = t.split(/\s*또는\s*/);
        items.push(makeGroup(parts.join(', '), 1, `(${parts.join(', ')} 중 1과목)`));
        return;
      }
      // A/B/C 중 n과목 (이상)
      const slash = t.match(/^([^()[\]]+\/[^()[\]]+?)\s*중\s*(\d)\s*과목(?:\s*이상)?(?:\s*이수)?$/);
      if (slash) {
        const parts = slash[1].split(/\s*\/\s*/);
        items.push(makeGroup(parts.join(', '), Number(slash[2]), `(${parts.join(', ')} 중 ${slash[2]}과목)`));
        return;
      }
      const direct = SUBJECT_KEY.get(squash(t));
      if (direct) { items.push({ type: 'sub', name: direct }); return; }
      if (squash(t) === '미적분') { items.push({ type: 'text', text: t, reason: '미적분Ⅰ·Ⅱ 중 어느 과목인지 원문 확인 필요' }); return; }
      const m = t.match(/^(수학|과학|사회|국어|영어)\s*\((.*)\)$/);
      if (m) {
        const inner = splitTop(m[2]).map((s) => s.trim());
        const subs = inner.map((s) => SUBJECT_KEY.get(squash(s)));
        if (inner.length && subs.every(Boolean) && !inner.some((s) => /^특히/.test(s))) {
          [...new Set(subs)].forEach((s) => items.push({ type: 'sub', name: s }));
          return;
        }
      }
      items.push({ type: 'text', text: t, reason: '교과 영역이나 조건 문장이라 자동 판정하지 않음' });
    });
    return items;
  }
  // 묶음 조건: 과목 이름과 {묶음}을 펼쳐 같은 과목은 한 번만 센다. 해석할 수 없으면 판정 불가 항목으로 만든다
  function makeGroup(inner, need, label) {
    const names = [];
    let unknown = false;
    splitTop(inner).forEach((s) => {
      const t = s.trim();
      const set = t.match(/^\{(.+)\}$/);
      if (set && SUBJECT_SETS[set[1]]) { names.push(...SUBJECT_SETS[set[1]]); return; }
      const k = SUBJECT_KEY.get(squash(t));
      if (k) names.push(k); else unknown = true;
    });
    const uniq = [...new Set(names)];
    if (unknown) return { type: 'text', text: label, reason: '묶음 안에 목록에 없는 과목·영역이 있어 자동 판정하지 않음' };
    if (!(need >= 1) || need > uniq.length) return { type: 'text', text: label, reason: `요구 과목 수(${need})가 서로 다른 인정 과목 수(${uniq.length})보다 많아 판정 불가` };
    return { type: 'group', names: uniq, need, label: label.replace(/\{과학진로선택\}/, '과학 진로 선택 과목') };
  }
  function splitTop(s) {
    const out = []; let depth = 0; let cur = '';
    for (const ch of s) {
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      if (ch === ')' || ch === ']' || ch === '}') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.filter((x) => x.trim());
  }
  // 항목 하나: 'ok' 충족 / 'miss' 미충족 / 'unknown' 판정 불가
  function itemState(it) {
    const p = state.subj.picked;
    if (it.type === 'sub') return p.has(it.name) ? 'ok' : 'miss';
    if (it.type === 'group') return it.names.filter((n) => p.has(n)).length >= it.need ? 'ok' : 'miss';
    return 'unknown';
  }
  function tally(items) {
    const t = { ok: 0, miss: 0, unknown: 0, auto: 0 };
    items.forEach((it) => { const s = itemState(it); t[s]++; if (s !== 'unknown') t.auto++; });
    return t;
  }
  // 모집단위 하나의 판정. 합격·지원자격 판정이 아니라 '대학이 밝힌 권장 이수 과목과의 대조'다
  function evaluate(r) {
    const coreItems = r.parsed.core.concat(r.parsed.all, r.ruleTier === 'core' ? r.parsed.rule : []);
    const recItems = r.parsed.rec.concat(r.ruleTier === 'rec' ? r.parsed.rule : []);
    const core = tally(coreItems); const rec = tally(recItems);
    const unknown = core.unknown + rec.unknown;
    let status;
    if (!coreItems.length && !recItems.length) status = r.review ? 'hold' : 'none';
    else if (r.review) status = 'hold';
    else if (core.miss) status = 'miss';
    else if (!core.auto && !rec.auto) status = 'unknown';
    else if (unknown) status = 'partial';
    else status = 'ok';
    return { core, rec, unknown, status };
  }
  const STATUS = {
    ok: ['full', '자동 확인한 조건 모두 충족'],
    partial: ['warn', '추가 확인 필요'],
    miss: ['miss', '핵심·반영 미충족 있음'],
    hold: ['warn', '판정 보류 · 원문 확인'],
    unknown: ['', '자동 판정 불가'],
    none: ['', '지정 과목 없음'],
  };
  const SORT_ORDER = { ok: 0, partial: 1, miss: 2, hold: 3, unknown: 4, none: 5 };

  function chipsHtml(items, kind) {
    const picking = state.subj.picked.size > 0;
    return items.map((it) => {
      if (it.type === 'text') return `<span class="sub-chip text" title="${esc(it.reason)}">${esc(it.text)}<span class="sr-only"> (${esc(it.reason)})</span></span>`;
      const s = itemState(it);
      const cls = !picking ? '' : s === 'ok' ? 'ok' : `miss ${kind === 'rec' ? 'rec' : ''}`;
      const mark = picking ? (s === 'ok' ? '✓ ' : '') : '';
      const sr = picking ? `<span class="sr-only"> (${s === 'ok' ? '충족' : '미충족'})</span>` : '';
      if (it.type === 'group') return `<span class="sub-chip group ${cls}">${mark}${esc(it.label)}${sr}</span>`;
      return `<span class="sub-chip ${cls}">${mark}${esc(it.name)}${sr}</span>`;
    }).join('');
  }

  function subjModeHtml() {
    const m = state.subj.mode;
    return `<div class="seg" role="group" aria-label="보기 고르기" style="margin-bottom:14px">
      <button data-mode="rec" aria-pressed="${m === 'rec'}">권장과목 대조</button>
      <button data-mode="kyojik" aria-pressed="${m === 'kyojik'}">교직이수 개설 학과</button></div>`;
  }

  function renderKyojik(target = views.subj) {
    const k = state.kj;
    const rows = state.kyojik;
    const areas = [...new Set(rows.map((r) => r.area).filter(Boolean))];
    const words = k.query.toLowerCase().split(/\s+/).filter(Boolean).map(squash);
    const list = rows.filter((r) => (!k.area || r.area === k.area)
      && words.every((w) => squash(`${r.univ} ${r.group} ${r.depts}`).toLowerCase().includes(w)));
    const byUniv = new Map();
    list.forEach((r) => { if (!byUniv.has(r.univ)) byUniv.set(r.univ, []); byUniv.get(r.univ).push(r); });
    const card = ([univ, items]) => `<article class="card unit">
        <div class="unit-head"><h3><span class="univ">${esc(items[0].area)}</span>${esc(univ)}</h3></div>
        ${items.map((r) => `<div class="req"><b>${esc(r.group)}</b><div class="subs">${r.depts.split(/,\s*(?![^()]*\))/).map((d) => `<span class="sub-chip">${esc(d)}</span>`).join('')}</div></div>`).join('')}
        <p class="unit-note"><span class="pg">2027학년도 기준 · 대교협 원문 ${esc(items[0].page)}쪽 · 2028학년도 입학생에게는 바뀔 수 있음</span></p>
      </article>`;
    const body = !rows.length
      ? `<div class="notice" style="margin-bottom:16px"><span>${state.live
        ? "시트에 '교직이수' 탭이 없거나 비어 있습니다. Apps Script를 4차 Code.gs로 다시 배포했는지 확인하세요."
        : '학년 코드를 넣어 시트에 연결한 선생님만 볼 수 있습니다. 원문에 \'무단전재 및 재배포 금지\'가 적혀 있어 공개 사이트 파일에는 싣지 않고 학교 시트에만 두었습니다.'}</span></div>`
      : `<div class="search-row">
          <label class="sr-only" for="kjSearch">대학·학과 이름으로 찾기</label>
          <input id="kjSearch" type="search" placeholder="대학이나 학과 이름 (예: 수학, 간호, 부산대 화학)" value="${esc(k.query)}">
          <label class="sr-only" for="kjArea">지역 고르기</label>
          <select id="kjArea" class="select"><option value="">전체 지역</option>${areas.map((a) => `<option ${a === k.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
        </div>
        <div id="kjResults">
        <div class="result-meta"><span>${byUniv.size}개 대학 · ${list.length}줄</span></div>
        ${byUniv.size ? [...byUniv].map(card).join('') : '<div class="empty">찾는 학과가 없습니다. 다른 이름으로 찾아보세요.</div>'}
        </div>`;
    target.innerHTML = `
      ${head('도구 · 2027학년도 기준', '교직이수 개설 학과',
        '대학별로 교직과정(중등 교원자격)을 이수할 수 있는 학과입니다. 사범대학이 아닌 학과를 고르는 학생 상담에 씁니다.')}
      ${subjModeHtml()}
      <div class="notice warn" style="margin-bottom:12px"><span><b>2027학년도 기준 자료입니다.</b> 지금 고3(2028학년도 입학)이 입학할 때는 바뀔 수 있고, 교직이수는 입학 후 선발 인원·성적 기준이 따로 있습니다. 상담 때 해당 대학 학과 안내를 꼭 함께 확인하세요.</span></div>
      <div class="notice" style="margin-bottom:16px"><span>출처: 한국대학교육협의회 「2027학년도 교직이수 개설 학과」(대입정보포털 어디가). 원문 그대로 옮겼습니다(원문 표기 오류도 고치지 않음).</span></div>
      ${body}`;
  }

  function renderSubj(target = views.subj) {
    if (state.subj.mode === 'kyojik') { renderKyojik(target); return; }
    const s = state.subj;
    const meta = window.RECOMMEND_META || {};
    const regions = [...new Set(state.recommend.map((r) => r.region).filter(Boolean))];
    const inRegion = state.recommend.filter((r) => !s.region || r.region === s.region);
    const univs = [...new Set(inRegion.map((r) => r.univ))];
    if (s.univ && !univs.includes(s.univ)) s.univ = '';
    const words = s.query.toLowerCase().split(/\s+/).filter(Boolean).map(squash);
    let list = inRegion.filter((r) => (!s.univ || r.univ === s.univ) && words.every((w) => r.hay.includes(w)));
    const picking = s.picked.size > 0;
    if (picking && s.sort === 'fit') {
      const key = (r) => {
        const e = evaluate(r);
        const ratio = (t) => (t.auto ? t.ok / t.auto : 0);
        return [SORT_ORDER[e.status], -ratio(e.core), -ratio(e.rec)];
      };
      list = list.map((r) => ({ r, k: key(r) })).sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2]).map((x) => x.r);
    }
    const shown = list.slice(0, s.limit);

    const pickHtml = SUBJECTS.map(([group, subs], gi) => {
      const chips = subs.map((n) => `<button class="pick" data-sub="${esc(n)}" aria-pressed="${s.picked.has(n)}">${esc(n)}</button>`).join('');
      const pickedHere = subs.filter((n) => s.picked.has(n)).length;
      return gi < 2
        ? `<div class="pick-group" role="group" aria-label="${group}"><p>${group}</p><div class="picks">${chips}</div></div>`
        : `<div class="pick-group"><details ${pickedHere ? 'open' : ''}><summary>${group}${pickedHere ? ` · ${pickedHere}` : ''}</summary><div class="picks" role="group" aria-label="${group}">${chips}</div></details></div>`;
    }).join('');

    const unitHtml = (r) => {
      const e = evaluate(r);
      const badges = [];
      if (picking) {
        const [cls, label] = STATUS[e.status];
        badges.push(`<span class="${cls}">${label}</span>`);
        if (e.core.auto) badges.push(`<span>핵심·반영 자동 ${e.core.ok}/${e.core.auto}</span>`);
        if (e.rec.auto) badges.push(`<span>권장 자동 ${e.rec.ok}/${e.rec.auto}</span>`);
        if (e.unknown) badges.push(`<span class="warn">추가 확인 ${e.unknown}</span>`);
      } else if (r.review) badges.push('<span class="warn">판정 보류 · 원문 확인</span>');
      const req = (label, items, kind) => items.length ? `<div class="req ${kind === 'core' ? 'core' : ''}"><b>${label}</b><div class="subs">${chipsHtml(items, kind)}</div></div>` : '';
      return `<article class="card unit status-${e.status}">
        <div class="unit-head"><h3><span class="univ">${esc(r.univ)}${r.group ? ` · ${esc(r.group)}` : ''}</span>${esc(r.unit)}</h3>
          <div class="score">${badges.join('')}</div></div>
        ${req('핵심', r.parsed.core, 'core')}${req('반영', r.parsed.all, 'core')}${req('권장', r.parsed.rec, 'rec')}
        ${r.parsed.rule.length ? req('비고 조건', r.parsed.rule, r.ruleTier) : ''}
        ${e.status === 'none' ? '<div class="req"><b>과목</b><div class="subs"><span class="sub-chip text">지정 없음</span></div></div>' : ''}
        ${r.review ? `<p class="unit-review">⚠ ${esc(r.review)}</p>` : ''}
        <p class="unit-note">${esc(r.note)}${recRef(r) ? `<span class="pg">${r.note ? '· ' : ''}${esc(recRef(r))}</span>` : ''}</p>
        ${recProvenance(r)}
      </article>`;
    };

    target.innerHTML = `
      ${head('도구 · 2022 개정 교육과정', '대학별 권장과목 대조',
        '학생이 이수했거나 이수할 과목을 고르면, 대학이 밝힌 핵심·권장 과목과 대조합니다. 고른 과목은 저장되지 않습니다.')}
      ${subjModeHtml()}
      <div class="notice warn" style="margin-bottom:12px"><span><b>지원자격·합격 가능성·가점 판정이 아닙니다.</b> 대학이 발표한 '권장 이수 과목'과 자동으로 대조할 수 있는 범위만 계산합니다.
        '추가 확인'은 교과 영역 표현, 과목 수·학점 조건, 뜻이 둘인 과목명('미적분' 등)처럼 프로그램이 판정하지 않은 조건 수입니다.</span></div>
      <div class="notice" style="margin-bottom:16px"><span>기준 자료: ${esc(meta.source || '')}. ${esc(meta.status || '')}. 지원 전 해당 대학의 최신 모집요강을 확인하세요.</span></div>
      <div class="subj-layout">
        <aside class="card picker" aria-label="이수 과목 고르기">
          <h2>이수 과목 <small>${s.picked.size}개 선택</small></h2>
          <p class="sub" style="margin:0">일반·진로·융합 선택 과목. 공통과목은 빼고 고르세요.</p>
          ${pickHtml}
          <div class="pick-tools">
            <button class="btn" data-preset="nat">자연계 기본</button>
            <button class="btn" data-preset="hum">인문계 기본</button>
            <button class="btn" data-preset="clear">모두 해제</button>
          </div>
        </aside>
        <div>
          <div class="search-row">
            <label class="sr-only" for="subjSearch">학과나 대학 이름으로 찾기</label>
            <input id="subjSearch" type="search" placeholder="학과나 대학 이름 (예: 간호, 컴퓨터, 고려대 화학)" value="${esc(s.query)}">
            ${regions.length ? `<label class="sr-only" for="subjRegion">권역 고르기</label>
            <select id="subjRegion" class="select"><option value="">전체 권역</option>${regions.map((g) => `<option ${g === s.region ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>` : ''}
            <label class="sr-only" for="subjUniv">대학 고르기</label>
            <select id="subjUniv" class="select"><option value="">전체 대학 (${univs.length})</option>${univs.map((u) => `<option ${u === s.univ ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>
          </div>
          <div id="subjResults">
          <div class="result-meta">
            <span>자료 ${list.length}줄${list.length > shown.length ? ` 중 ${shown.length}줄 표시` : ''} <small class="muted">(한 줄에 여러 모집단위가 묶여 있을 수 있음)</small></span>
            ${picking ? `<div class="seg" role="group" aria-label="정렬"><button data-sort="source" aria-pressed="${s.sort === 'source'}">자료 순</button><button data-sort="fit" aria-pressed="${s.sort === 'fit'}">자동 확인 결과 순</button></div>` : '<span>과목을 고르면 대조 결과가 표시됩니다</span>'}
          </div>
          ${picking && s.sort === 'fit' ? '<p class="muted small" style="margin:-4px 2px 10px">정렬 순서: 모두 충족 → 추가 확인 필요 → 미충족 있음 → 판정 보류 → 자동 판정 불가 → 지정 없음. 합격 가능성이나 전공 적합도 순위가 아닙니다.</p>' : ''}
          ${shown.length ? shown.map(unitHtml).join('') : '<div class="empty">찾는 모집단위가 없습니다. 다른 이름으로 찾아보세요.</div>'}
          ${list.length > shown.length ? `<p style="text-align:center"><button class="btn" data-more>더 보기 (${list.length - shown.length}줄 남음)</button></p>` : ''}
          ${seedOfferHtml()}
          <p class="muted" style="font-size:12px;margin-top:14px">출처: ${state.recommendSource === 'sheet' ? '구글 시트 \'권장과목\' 탭' : esc(meta.source || '')}. 권역별 엑셀 ${state.recommend.length.toLocaleString()}줄을 옮겨 두었습니다. 점선 항목은 자동 판정하지 않는 조건입니다(마우스를 올리거나 화면 읽기 프로그램으로 이유 확인).</p>
          </div>
        </div>
      </div>`;
  }
  function seedOfferHtml() {
    if (!state.live || state.recommendSource === 'sheet') return '';
    return `<div class="notice" style="margin-top:16px;align-items:center;justify-content:space-between;flex-wrap:wrap">
      <span>이 표를 구글 시트 '권장과목' 탭으로 보내면 선생님들이 대학을 추가하거나 고칠 수 있습니다. 탭이 비어 있을 때만 채웁니다.</span>
      <button class="btn dark" data-seed>시트로 보내기</button></div>`;
  }

  views.subj.addEventListener('click', async (ev) => {
    const s = state.subj;
    const mode = ev.target.closest('[data-mode]');
    if (mode) { s.mode = mode.dataset.mode; renderSubjKeep(); return; }
    const b = ev.target.closest('[data-sub]');
    if (b) { const n = b.dataset.sub; s.picked.has(n) ? s.picked.delete(n) : s.picked.add(n); renderSubjKeep(); return; }
    const p = ev.target.closest('[data-preset]');
    if (p) {
      const presets = {
        nat: ['대수', '미적분Ⅰ', '확률과 통계', '미적분Ⅱ', '기하', '물리학', '화학', '생명과학'],
        hum: ['대수', '미적분Ⅰ', '확률과 통계', '사회와 문화', '세계시민과 지리', '현대사회와 윤리', '화법과 언어', '독서와 작문', '문학', '영어Ⅰ', '영어Ⅱ'],
      };
      if (p.dataset.preset === 'clear') s.picked.clear(); else (presets[p.dataset.preset] || []).forEach((n) => s.picked.add(n));
      renderSubjKeep();
      return;
    }
    const sort = ev.target.closest('[data-sort]');
    if (sort) { s.sort = sort.dataset.sort; renderSubjKeep(); return; }
    if (ev.target.closest('[data-more]')) { s.limit += 40; renderSubjKeep(); return; }
    if (ev.target.closest('[data-seed]')) {
      // Code.gs의 권장과목 머리글 순서: 12개 필드 + 자료집 쪽 + 근거 칸 6개(기본 자료는 엑셀 제목의 학년도와 '검증 대기'만 채우고 나머지는 비움)
      const rows = state.recommend.map((r) => REC_FIELDS.map((k) => r[k]).concat(r.page, r.appYear || '2028학년도 대입', r.track, r.srcUrl, r.srcPage, r.checkedAt, r.verify || '검증 대기'));
      try {
        await api('seedRecommend', { rows });
        toast(`${rows.length}줄을 시트 '권장과목' 탭에 만들었습니다.`);
        state.recommendSource = 'sheet';
        renderSubjKeep();
      } catch (err) { toast(`보내지 못했습니다: ${err.message}`); }
    }
  });
  views.subj.addEventListener('input', (ev) => {
    const id = ev.target.id;
    if (id !== 'subjSearch' && id !== 'kjSearch') return;
    if (id === 'kjSearch') state.kj.query = ev.target.value;
    else { state.subj.query = ev.target.value; state.subj.limit = 40; }
    refreshResults(views.subj, renderSubj, id === 'kjSearch' ? '#kjResults' : '#subjResults');
  });
  views.subj.addEventListener('change', (ev) => {
    if (ev.target.id === 'subjUniv') { state.subj.univ = ev.target.value; state.subj.limit = 40; renderSubjKeep(); }
    if (ev.target.id === 'kjArea') { state.kj.area = ev.target.value; renderSubjKeep(); }
    if (ev.target.id === 'subjRegion') { state.subj.region = ev.target.value; state.subj.univ = ''; state.subj.limit = 40; renderSubjKeep(); }
  });
  // 과목을 고를 때 왼쪽 목록의 스크롤 위치와 키보드 초점을 지킨다
  // 검색어를 칠 때는 결과 부분만 바꾼다. 검색칸까지 다시 만들면 한글 조합이 끊겨 'ㅅㅜㅎㅏ'처럼 자모가 따로 들어간다
  function refreshResults(view, render, sel) {
    const live = view.querySelector(sel);
    const tmp = document.createElement('div');
    render(tmp);
    const fresh = tmp.querySelector(sel);
    if (live && fresh) live.replaceWith(fresh); else render();
  }
  function renderSubjKeep() {
    const picker = views.subj.querySelector('.picker');
    const top = picker ? picker.scrollTop : 0;
    keepFocus(views.subj, renderSubj);
    const again = views.subj.querySelector('.picker');
    if (again) again.scrollTop = top;
  }

  // ───────── 자료실

  function renderRes(target = views.res) {
    const q = state.resQuery.toLowerCase();
    const list = state.data.resources.filter((r) => !q || (r.name + r.desc + r.cat).toLowerCase().includes(q));
    const cats = [...new Set(list.map((r) => r.cat))];
    const used = (id) => [...new Set(state.data.tasks.filter((t) => t.links.includes(id)).map((t) => t.month))]
      .sort((a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b)).map(monthShort);
    const missing = state.data.resources.filter((r) => !r.url && !r.locked).length;
    const locked = state.data.resources.filter((r) => r.locked && !r.url).length;
    const lead = [
      missing ? `링크가 비어 있는 자료 ${missing}개: 구글 드라이브에 올린 뒤 시트의 '자료' 탭 링크 칸에 주소를 넣으면 열립니다.` : '',
      locked ? `교사용 자료 ${locked}개는 학년 코드를 넣어야 링크가 보입니다.` : '',
    ].filter(Boolean).join(' ');
    target.innerHTML = `
      ${head('자료', '자료실', lead)}
      <div class="res-tools">
        <label class="sr-only" for="resSearch">자료 찾기</label>
        <input id="resSearch" type="search" placeholder="자료 이름으로 찾기" value="${esc(state.resQuery)}">
      </div>
      <div id="resResults">
      ${cats.map((c) => `<section class="res-group"><h3>${esc(c)}</h3><div class="res-list">${list.filter((r) => r.cat === c).map((r) => {
        const u = used(r.id);
        return `<div class="card res"><b>${esc(r.name)}</b><p>${esc(r.desc)}</p>
          <div class="row"><span class="used">${u.length ? '쓰는 달: ' + u.join(', ') : ''}</span>
          ${r.url ? (r.url.startsWith('#') ? `<a class="btn" href="${esc(r.url)}">열기 →</a>` : `<a class="btn" href="${esc(r.url)}" target="_blank" rel="noopener">열기 ↗</a>`) : `<span class="btn off">${r.locked ? '교사용 · 코드 필요' : '링크 미등록'}</span>`}</div></div>`;
      }).join('')}</div></section>`).join('') || '<div class="empty">찾는 자료가 없습니다.</div>'}
      </div>`;
  }
  views.res.addEventListener('input', (ev) => {
    if (ev.target.id !== 'resSearch') return;
    state.resQuery = ev.target.value;
    refreshResults(views.res, renderRes, '#resResults');
  });

  // ───────── 폼 요약

  async function renderForms(force) {
    const top = head('도구', '구글폼 응답 요약', '구글폼의 응답 수와 날짜별 인원을 숫자로만 보여 줍니다. 학생 이름이나 응답 내용은 사이트로 오지 않습니다.');
    if (!state.live) { views.forms.innerHTML = top + needLiveHtml('폼 요약'); return; }
    if (!state.forms || force) {
      views.forms.innerHTML = top + '<div class="empty" role="status">폼 응답을 세는 중입니다…</div>';
      try {
        state.forms = (await api('forms', { force: !!force })).forms || [];
      } catch (err) {
        views.forms.innerHTML = top + `<div class="empty">폼 요약을 불러오지 못했습니다: ${esc(err.message)}</div>`;
        return;
      }
      if (state.view !== 'forms') return;
    }
    const list = state.forms.filter((f) => !state.formsMine || !f.cls || f.cls === state.cls);
    views.forms.innerHTML = `${top}
      <div class="toolbar">
        <div class="seg" role="group" aria-label="보기 범위">
          <button data-mine="1" aria-pressed="${state.formsMine}">우리 반${state.cls ? ` (${esc(state.cls)})` : ''}과 공통</button>
          <button data-mine="0" aria-pressed="${!state.formsMine}">전체</button>
        </div>
        <button class="btn" data-act="reload-forms">지금 다시 세기</button>
      </div>
      ${list.length ? `<div class="forms-grid">${list.map(formHtml).join('')}</div>` : `<div class="empty"><h3>보여 줄 폼이 없습니다</h3>
        <p>시트의 '폼 요약' 탭에 폼 응답 시트 주소와 탭 이름을 넣으면 여기에 나옵니다.</p></div>`}`;
  }
  function formHtml(f) {
    if (f.error) return `<div class="card form-card"><h3>${esc(f.name)}</h3><p class="err">${esc(f.error)}</p></div>`;
    const dates = Object.keys(f.dates || {}).sort();
    const max = Math.max(1, ...dates.map((d) => f.dates[d]));
    const unit = f.dateBasis === 'students' ? '명' : '건';
    const hist = dates.map((d) => {
      const dt = parseDate(d);
      return `<div class="hist-row ${dt < today ? 'past' : ''}"><span>${dt.getMonth() + 1}.${dt.getDate()} (${WEEK[dt.getDay()]})</span>
        <div class="track" aria-hidden="true"><i style="width:${(f.dates[d] / max) * 100}%"></i></div><b>${f.dates[d]}${unit}</b></div>`;
    }).join('');
    const students = typeof f.students === 'number';
    return `<div class="card form-card">
      <h3>${esc(f.name)}</h3>
      <div class="task-meta"><span class="chip">${f.cls ? esc(f.cls) : '공통'}</span><span>${esc(f.desc)}</span></div>
      <div class="nums">
        <div><b>${f.responses}</b><span>응답(건)</span></div>
        ${students ? `<div><b>${f.students}</b><span>학생(명)</span></div>` : ''}
        ${f.unidentified ? `<div><b>${f.unidentified}</b><span>학번 빈 응답</span></div>` : ''}
        ${students && f.target ? `<div><b>${Math.max(0, f.target - f.students)}</b><span>미제출 (${f.target}명 기준)</span></div>` : ''}
      </div>
      <p class="muted small" style="margin:-4px 0 10px">${students
        ? `학생 수는 「${esc(f.uniqueKey || '')}」 열 기준이며, 같은 학생이 여러 번 내면 가장 최근 응답만 셉니다. 날짜별 인원도 학생 기준(한 학생이 같은 날짜를 두 칸에 적어도 1명)입니다.`
        : '학번(중복 확인) 열을 지정하지 않아 학생 수를 셀 수 없습니다. 아래 날짜별 숫자는 응답 건수입니다.'}${f.inferredYear ? ' 연도가 없는 날짜는 학년도 기준(3~12월은 그해, 1~2월은 다음 해)으로 연도를 붙였습니다.' : ''}${f.invalidDates ? ` 날짜로 읽을 수 없는 값 ${f.invalidDates}개는 뺐습니다.` : ''}</p>
      ${hist ? `<div class="hist">${hist}</div>` : ''}
      <p class="muted small" style="margin:12px 0 0">${f.latest ? `마지막 응답 ${new Date(f.latest).toLocaleString('ko-KR')} · ` : ''}${f.countedAt ? `집계 시각 ${new Date(f.countedAt).toLocaleString('ko-KR')}` : ''}</p>
    </div>`;
  }
  views.forms.addEventListener('click', (ev) => {
    const mine = ev.target.closest('[data-mine]');
    if (mine) { state.formsMine = mine.dataset.mine === '1'; keepFocus(views.forms, () => renderForms()); return; }
    if (ev.target.closest('[data-act="reload-forms"]')) renderForms(true);
  });

  // ───────── 화면 이동, 반 선택, 설정

  function viewFromHash() { const h = location.hash.replace('#', ''); return VIEWS.includes(h) ? h : ''; }
  function switchView(v, fromUser) {
    state.view = v;
    sset(LS, 'hr.view', v);
    if (location.hash !== `#${v}`) history.replaceState(null, '', `#${v}`);
    render();
    window.scrollTo({ top: 0 });
    // 메뉴로 화면을 바꾸면 새 화면 제목으로 초점을 옮긴다(화면 읽기 프로그램용)
    if (fromUser !== false) { const h = views[v].querySelector('h1'); if (h) h.focus({ preventScroll: true }); }
  }
  // 왼쪽 메뉴, 아래 탭 바, 더보기 시트 어디서 눌러도 같은 화면 이동
  const moreSheet = $('#moreSheet');
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('.nav [data-view], .tabbar [data-view], .more-sheet [data-view]');
    if (!b) return;
    if (moreSheet.open) moreSheet.close();
    switchView(b.dataset.view);
  });
  $('#moreBtn').addEventListener('click', () => moreSheet.showModal());
  // 시트 바깥(어두운 부분)을 누르면 닫는다
  moreSheet.addEventListener('click', (ev) => { if (ev.target === moreSheet) moreSheet.close(); });
  window.addEventListener('hashchange', () => { const v = viewFromHash(); if (v && v !== state.view) switchView(v); });
  $('#classSelect').addEventListener('change', (ev) => {
    state.cls = ev.target.value;
    sset(LS, yearKey('cls'), state.cls);
    state.susi.open = '';
    render();
    // 반을 바꾸면 그 반 코드 상태와 연명부를 다시 확인한다
    checkClassAuth(false);
  });

  // 14차: 우리 반 코드가 정해져 있는지·맞는지 서버에 묻고, 맞으면 연명부도 받는다(학년 코드로 연결됐을 때만)
  async function checkClassAuth(loud) {
    const cls = state.cls;
    if (!state.live || !cls) return;
    try {
      const a = await api('classCheck', { cls });
      state.clsAuth[cls] = { set: !!a.set, valid: !!a.valid };
    } catch (err) {
      // 13차 이하 서버면 '알 수 없는 요청' → 반 코드 없이 예전처럼
      state.clsAuth[cls] = { set: false, valid: false, old: true };
      if (loud) console.warn(err);
    }
    await loadRoster(cls);
    if (state.view === 'susi') renderSusiKeep();
    if (state.view === 'self') renderSelfKeep();
  }

  const dialog = $('#settings');
  function renderPendingBox() {
    const box = $('#pendingBox');
    const list = state.live ? pendingLocal() : [];
    if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
    const byCls = {};
    list.forEach((x) => { byCls[x.cls] = (byCls[x.cls] || 0) + 1; });
    box.hidden = false;
    box.innerHTML = `<p><b>이 기기에만 저장된 기록 ${list.length}개</b> (${esc(state.data.settings.school)} ${esc(state.data.settings.year)}학년도, 이 브라우저)<br>
      ${Object.keys(byCls).map((c) => `${esc(c)} ${byCls[c]}개`).join(' · ')}</p>
      <p class="muted small">시트에 이미 같은 반·업무 기록이 있으면 덮어쓰지 않고 보류합니다. 실패한 항목은 남겨 두어 다시 올릴 수 있습니다.</p>
      <button type="button" class="btn dark" id="uploadPending">시트로 올리기</button>`;
  }
  function openSettings() {
    $('#connInfo').textContent = SCRIPT_URL
      ? (state.source === 'error'
        ? '시트에 연결하지 못해 기본 데이터를 보여 주고 있습니다. Apps Script 배포 상태를 확인해 주세요.'
        : '시트 연결 모드: 업무·일정·자료를 구글 시트에서 불러옵니다. 시트를 고친 내용은 최대 1분 뒤 서버에 반영되고, 열린 화면에는 「새로고침」을 누르거나 다른 창에서 돌아오면 보입니다.')
      : '오프라인 모드: site/config.js 에 Apps Script 주소가 없어 기본 데이터로 동작합니다. 체크와 메모는 이 브라우저에만 저장됩니다.';
    $('#fetchInfo').textContent = state.fetchedAt ? `마지막으로 불러온 시각: ${state.fetchedAt.toLocaleString('ko-KR')}` : '';
    const input = $('#codeInput');
    input.value = state.code;
    input.disabled = !SCRIPT_URL;
    $('#codeSave').disabled = !SCRIPT_URL;
    $('#refreshBtn').disabled = !SCRIPT_URL;
    $('#codeRemember').checked = state.remember;
    $('#codeRemember').disabled = !SCRIPT_URL;
    const ci = $('#clsCodeInput');
    ci.value = state.cls ? clsCodeOf(state.cls) : '';
    ci.disabled = !SCRIPT_URL || !state.cls;
    $('#clsCodeFor').textContent = state.cls ? `(${state.cls})` : '(먼저 왼쪽 아래에서 반을 고르세요)';
    const msg = $('#codeMsg');
    msg.className = 'msg' + (state.live ? ' good' : '');
    msg.textContent = state.live ? `학년 코드 확인됨: 체크가 시트와 공유되고 있습니다.${clsAuthText()}` : '';
    renderPendingBox();
    dialog.showModal();
  }
  // 우리 반 코드가 어떤 상태인지 한 줄로
  function clsAuthText() {
    const a = state.clsAuth[state.cls];
    if (!state.cls || !a) return '';
    if (!a.set) return ` ${state.cls}은 반 코드가 아직 없어 학년 코드만으로 고칠 수 있습니다(연명부는 시트에 둘 수 없음).`;
    return a.valid ? ` ${state.cls} 반 코드 확인됨.` : ` ${state.cls} 반 코드가 맞지 않습니다. 고치기와 연명부 보기가 막힙니다.`;
  }
  $('#statusBtn').addEventListener('click', openSettings);
  document.addEventListener('click', (ev) => {
    if (ev.target.closest('#uploadPending')) { uploadPending(); return; }
    if (!ev.target.closest('[data-open-settings]')) return;
    if (moreSheet.open) moreSheet.close();
    openSettings();
  });
  $('#refreshBtn').addEventListener('click', async () => { await refresh(true); openSettings(); });
  $('#codeSave').addEventListener('click', async () => {
    const msg = $('#codeMsg');
    state.code = $('#codeInput').value.trim();
    state.remember = $('#codeRemember').checked;
    if (!state.code) { msg.className = 'msg bad'; msg.textContent = '학년 코드를 넣어 주세요.'; return; }
    msg.className = 'msg'; msg.textContent = '확인 중…';
    try {
      // 반 코드는 반마다 따로 기억한다(학년 코드와 같은 곳: 기본은 이 탭, '기억하기'를 고르면 이 기기)
      if (state.cls) setClsCode(state.cls, $('#clsCodeInput').value.trim());
      await goLive(false);
      // 기본은 이 탭(세션)에만 기억한다. '이 기기에 기억하기'를 고른 경우만 브라우저에 남긴다
      sset(SS, CODE_KEY, state.code);
      if (state.remember) sset(LS, CODE_KEY, state.code); else sdel(LS, CODE_KEY);
      if (state.remember) sset(LS, CLS_CODE_KEY, sget(SS, CLS_CODE_KEY, {})); else sdel(LS, CLS_CODE_KEY);
      state.forms = null;
      await checkClassAuth(true);
      msg.className = 'msg good';
      msg.textContent = `확인됨: 이제 체크가 시트에 저장됩니다.${clsAuthText()}`;
      renderPendingBox();
      render();
    } catch (err) {
      msg.className = 'msg bad';
      msg.textContent = err.message;
    }
  });
  $('#codeClear').addEventListener('click', () => {
    state.code = '';
    state.live = false;
    state.forms = null;
    sdel(SS, CODE_KEY);
    sdel(LS, CODE_KEY);
    sdel(SS, CLS_CODE_KEY);
    sdel(LS, CLS_CODE_KEY);
    state.clsAuth = {};
    state.susi.roster = {};
    state.progress = sget(LS, scope('progress'), {});
    state.susi.server = null;
    state.susi.steps = sget(LS, scope('susi-steps'), {});
    state.self.server = null;
    state.self.rows = sget(LS, scope('selfcheck'), {});
    $('#codeInput').value = '';
    $('#codeMsg').className = 'msg';
    $('#codeMsg').textContent = '이 기기에서 학년 코드를 지웠습니다. 시트의 기록은 그대로입니다. 이 기기에 남은 체크·메모를 지우려면 「이 기기 기록 지우기」를 누르세요.';
    renderPendingBox();
    render();
  });
  $('#localClear').addEventListener('click', () => {
    const key = scope('progress', 'local');
    const n = Object.values(sget(LS, key, {})).reduce((sum, c) => sum + Object.keys(c || {}).length, 0);
    if (!n) { $('#codeMsg').className = 'msg'; $('#codeMsg').textContent = '이 기기에 저장된 체크·메모가 없습니다.'; return; }
    if (!window.confirm(`이 브라우저에 저장된 ${state.data.settings.year}학년도 체크·메모 ${n}개를 지웁니다. 시트의 기록은 지우지 않습니다. 계속할까요?`)) return;
    sdel(LS, key);
    if (!state.live) state.progress = {};
    $('#codeMsg').className = 'msg';
    $('#codeMsg').textContent = `이 기기의 기록 ${n}개를 지웠습니다.`;
    renderPendingBox();
    render();
  });

  let toastTimer;
  function toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  // ───────── 자료 도우미(채팅)
  //
  // 1) 이 브라우저에 있는 자료(업무·일정·자료실·권장과목, 시트 연결 시 교직이수)에서 질문과 맞는 줄을 찾는다(무료)
  // 2) 시트에 연결되어 있으면 서버가 드라이브 '챗봇 자료' 폴더도 찾아 준다
  // 3) 서버에 AI 키가 있으면 찾은 자료만 근거로 AI가 문장으로 정리한다. 근거 번호 [n]은 아래 출처 목록과 이어진다

  // 자료 도우미 캐릭터 '다람이': 도토리를 든 다람쥐 2D 도트 그림 (24×24칸, 직접 찍음. 12차에서 로봇 모양을 바꿈)
  // 글자 하나가 한 칸이다. 아래 SQUIRREL_COLORS에서 글자마다 색을 정한다('.'은 빈칸).
  // 고칠 때는 모든 줄이 24글자인지 확인한다. 그림에 id를 쓰지 않으므로 한 화면에 여러 번 넣어도 색이 겹치지 않는다.
  const SQUIRREL_PIXELS = [
    '........................',
    '...kk.........kk........',
    '..kook.......kook.......',
    '..koikkkkkkkkkiok.......',
    '..koioosososooiok..kkk..',
    '.kooooosososoooookkotok.',
    '.kooooosososoooookoottok',
    '.koooooooooooooookottook',
    '.koooweoooooweoookottook',
    '.koooeeocccoeeoookoottok',
    '.koppccccnccccppokdottok',
    '.kocccccncncccccokdootok',
    '..kocccccccccccokdootok.',
    '...kkkkkkkkkkkkkkdootok.',
    '....koocchccook.kdootok.',
    '....koohhhhhook.kdotook.',
    '....kodaaaaadokkdootok..',
    '....kodayaaadokkdotook..',
    '....koocaaacookddoook...',
    '....kooccaccookdoook....',
    '....kooocccoookdook.....',
    '...kddddkkkddddkkk......',
    '....kkkk...kkkk.........',
    '........................',
  ];
  const SQUIRREL_COLORS = {
    k: '#4a2a14', // 테두리
    o: '#e58f3f', // 털
    d: '#bf6a2b', // 털 그늘
    s: '#7a4520', // 이마 줄무늬
    t: '#f8cd8f', // 꼬리 밝은 줄
    c: '#fff1d8', // 얼굴·배 크림색
    i: '#f6b19a', // 귀 안쪽
    p: '#ff9c8f', // 볼
    e: '#2b1a10', // 눈
    w: '#ffffff', // 눈 반짝임
    n: '#6b3a1c', // 코·입
    h: '#8a5326', // 도토리 모자
    a: '#f0b24e', // 도토리
    y: '#ffd98a', // 도토리 반짝임
  };
  const SQUIRREL_SVG = (() => {
    const out = [];
    SQUIRREL_PIXELS.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const ch = row[x];
        let w = 1;
        while (x + w < row.length && row[x + w] === ch) w += 1; // 같은 색이 이어지면 한 칸으로 묶는다
        if (SQUIRREL_COLORS[ch]) out.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${SQUIRREL_COLORS[ch]}"/>`);
        x += w;
      }
    });
    return `<svg class="squirrel" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">${out.join('')}</svg>`;
  })();
  function squirrelSvg() { return SQUIRREL_SVG; }
  const CHAT_AI_SOURCES = 8;       // AI에 보내는 사이트 자료 수(질문과 직접 관련된 것만)
  const CHAT_AI_TEXT = 400;        // 자료 하나당 보내는 글자 수
  const CHAT_TIMEOUT_MS = 40000;   // 이보다 오래 걸리면 '이번 AI 답변 실패'로 보고 검색 결과를 보여 준다
  const CHAT_EXAMPLES = ['9월에 할 일', '수시 원서 접수 일정', '부산대 수학교육 권장과목', '수학과 교직이수 되는 대학', '지역의사제 지원자격'];
  const CHAT_HINTS = [
    [/교직/, '교직이수'], [/권장|반영|과목|이수/, '권장과목'], [/일정|날짜|언제|마감|접수|기간|발표/, '일정'],
    [/업무|할\s*일|챙길|해야|준비/, '업무'], [/양식|자료|사이트|링크|폼/, '자료'],
  ];

  function chatDocs() {
    const d = state.data;
    const out = [];
    d.tasks.forEach((t) => out.push({
      kind: '업무', title: `${monthShort(t.month)} · ${t.title}`, text: [t.when, t.detail, t.note].filter(Boolean).join(' · '),
      key: `${t.title} ${t.cat}`, ref: `업무 ${t.id}`, month: t.month, go: { view: 'month', month: t.month },
    }));
    d.events.forEach((e) => out.push({
      kind: '일정', title: `${e.date}${e.end ? `~${e.end}` : ''}${e.time ? ` ${e.time}` : ''} ${e.title}`, text: e.note, show: e.title, showText: eventWhen(e),
      key: e.title, ref: `일정 ${e.date}`, month: String(Number(e.date.slice(5, 7))), go: { view: 'year' },
    }));
    d.resources.forEach((r) => out.push({
      kind: '자료', title: r.name, text: `${r.cat} · ${r.desc}`, key: r.name, ref: `자료실 ${r.id}`, go: { view: 'res', query: r.name },
    }));
    state.recommend.forEach((r) => out.push({
      kind: '권장과목', title: `${r.univ} ${r.group ? `${r.group} ` : ''}${r.unit}`,
      text: [r.core && `핵심: ${r.core}`, r.rec && `권장: ${r.rec}`, r.all && `반영: ${r.all}`, r.note && `비고: ${r.note}`, r.review && `확인 필요: ${r.review}`].filter(Boolean).join(' / '),
      key: `${r.univ} ${r.group} ${r.unit}`, ref: `권장과목 ${recRef(r)}`, go: { view: 'subj', query: `${r.univ} ${r.unit}` },
      univ: univBase(r.univ), unit: r.unit,
    }));
    state.kyojik.forEach((k) => out.push({
      kind: '교직이수', title: `${k.univ} · ${k.group}`, text: k.depts, key: `${k.univ} ${k.depts}`,
      ref: `교직이수 원문 ${k.page}쪽`, go: { view: 'subj', mode: 'kyojik', query: k.univ },
      univ: univBase(k.univ), unit: k.depts,
    }));
    return out;
  }
  // '강원대(춘천)', '경희대(서울·국제)' → '강원대', '경희대' (질문에는 보통 캠퍼스를 빼고 적는다)
  function univBase(u) { return squash(str(u).replace(/\(.*$/, '')).toLowerCase(); }
  // 질문에 나온 대학 이름(사이트 자료에 있는 대학만). 긴 이름부터 맞춰 '서울대'가 '서울과기대' 안에서 잘못 잡히지 않게 한다
  function chatUnivsIn(q) {
    const sq = squash(q).toLowerCase();
    const names = [...new Set(state.recommend.map((r) => univBase(r.univ)).concat(state.kyojik.map((k) => univBase(k.univ))))]
      .filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
    const found = [];
    let rest = sq;
    names.forEach((n) => { if (rest.includes(n)) { found.push(n); rest = rest.split(n).join(' '); } });
    return found;
  }
  // 수시를 물으면 정시·추가모집을, 정시를 물으면 수시를 기본으로 뺀다(질문에 둘 다 있으면 모두 둠)
  function roundExcluded(q, title) {
    const sui = /수시/.test(q);
    const jung = /정시|추가\s*모집/.test(q);
    if (sui && !jung) return /정시|추가모집/.test(title);
    if (jung && !sui) return /수시/.test(title);
    return false;
  }

  function chatTerms(q) {
    const words = q.replace(/[?!.,·()[\]"'~]/g, ' ').split(/\s+/).map((w) => w.replace(CHAT_TAIL, '')).filter((w) => w.length >= 2);
    const grams = [];
    words.forEach((w) => { for (let i = 0; i < w.length - 1; i++) grams.push(w.slice(i, i + 2)); });
    return { words, grams };
  }

  // 낱말이 대학·학과·업무 이름에 맞으면 크게, 내용에 맞으면 중간, 두 글자 조각이 맞으면 작게 점수를 준다.
  // 질문에 대학 이름이 있으면 그 대학 자료를 크게 올리고 다른 대학 자료는 내린다. 학과 이름이 정확히 맞으면 더 올린다.
  // 1등 점수의 40%에 못 미치는 자료는 버린다(AI에 관계없는 자료를 보내지 않으려고)
  function chatSearch(q, limit) {
    const { words, grams } = chatTerms(q);
    const month = (q.match(/(\d{1,2})\s*월/) || [])[1];
    const hints = CHAT_HINTS.filter(([re]) => re.test(q)).map(([, k]) => k);
    if (!words.length && !month) return [];
    const univs = chatUnivsIn(q);
    // 학과 낱말: 대학 이름·일반 낱말을 뺀 나머지('수학교육과'는 끝의 '과'가 떨어져 '수학교육'으로 들어온다)
    const deptWords = words.map((w) => squash(w).toLowerCase()).filter((w) => !univs.includes(w) && !/권장|반영|교직|과목|이수|대학|알려|어디/.test(w));
    const scored = chatDocs().map((d) => {
      if ((d.kind === '일정' || d.kind === '업무') && roundExcluded(q, d.title)) return null;
      const key = squash(d.key).toLowerCase();
      const body = squash(`${d.title} ${d.text}`).toLowerCase();
      let s = 0;
      let wordHit = false;
      words.forEach((w) => {
        const lw = w.toLowerCase();
        if (key.includes(lw)) { s += 6; wordHit = true; } else if (body.includes(lw)) { s += 3; wordHit = true; }
      });
      let g = 0;
      grams.forEach((x) => { if (body.includes(x.toLowerCase())) g++; });
      s += g;
      const monthHit = month && d.month === String(Number(month));
      if (monthHit) s += 8;
      if (!(wordHit || monthHit || (grams.length && g >= Math.ceil(grams.length * 0.6)))) return null;
      if (hints.includes(d.kind)) s *= 1.6;
      if (univs.length && d.univ) {
        if (univs.includes(d.univ)) {
          s = s * 3 + 20;
          if (deptWords.some((w) => squash(d.unit).toLowerCase().includes(w))) s += 30;
        } else s *= 0.2;
      }
      return { d, s };
    }).filter(Boolean).sort((a, b) => b.s - a.s);
    const top = scored.length ? scored[0].s : 0;
    return scored.filter((x) => x.s >= top * 0.4).slice(0, limit).map((x) => x.d);
  }

  // ── 저장된 데이터만으로 답할 수 있는 질문은 AI 없이 바로 답한다
  //  일정: "수시 원서 접수 일정", "수능 언제" → 일정 탭에서 이름이 맞는 일정(수시를 물으면 정시·추가모집은 뺌)
  //  달별 업무 목록: "9월에 할 일" → 그 달 업무(★ 꼭 챙길 것 먼저)
  //  요약·고르기·개수 요청·비교·이어지는 질문은 AI가 맡는다(AI가 안 되면 규칙으로 고른 결과를 'AI 아님'으로 보여 줌)
  const CHAT_NEEDS_AI = /요약|정리|골라|추려|뽑아|\d+\s*가지|(한|두|세|네|다섯)\s*가지|비교|차이|왜|이유|어떻게|중요한|우선/;
  const CHAT_FOLLOW = /^\s*(그\s*중|이\s*중|그\s*가운데|거기서|그\s*안에서|위에서|방금)/;
  const CHAT_SCHEDULE = /일정|언제|날짜|기간|마감|며칠|몇\s*일/;
  const CHAT_EVENT_STOP = new Set(['일정', '언제', '날짜', '기간', '마감', '며칠', '알려줘', '알려', '주세요', '좀', '해줘', '언제야', '언제예요']);
  // 일정 이름의 다른 표기(질문은 '수능', 일정 이름은 '대학수학능력시험')
  function eventTitleKey(e) { return squash(`${e.title} ${e.type || ''}`.replace(/대학수학능력시험/g, '수능 대학수학능력시험')).toLowerCase(); }
  function monthTasks(m) {
    const order = (t) => (t.star ? 0 : 1);
    const list = state.data.tasks.filter((t) => t.month === m).sort((a, b) => order(a) - order(b));
    const every = state.data.tasks.filter((t) => t.month === '매월');
    return { list, every };
  }
  function chatDirect(q) {
    if (CHAT_NEEDS_AI.test(q) || CHAT_FOLLOW.test(q)) return null;
    const month = (q.match(/(\d{1,2})\s*월/) || [])[1];
    const words = chatTerms(q).words.map((w) => squash(w).toLowerCase()).filter((w) => !CHAT_EVENT_STOP.has(w) && !/^\d+월$/.test(w));
    // 1) 일정: 질문 낱말이 일정 이름에 모두 들어 있을 때 바로 답한다
    //    ('일정·언제' 같은 말이 있으면 낱말이 셋 이상일 때 3분의 2 이상만 맞아도 된다)
    if (words.length && (CHAT_SCHEDULE.test(q) || !month)) {
      const scored = state.data.events.filter((e) => !roundExcluded(q, e.title))
        .map((e) => ({ e, s: words.filter((w) => eventTitleKey(e).includes(w)).length })).filter((x) => x.s > 0);
      const max = scored.reduce((m, x) => Math.max(m, x.s), 0);
      const need = CHAT_SCHEDULE.test(q) && words.length >= 3 ? Math.ceil(words.length * 2 / 3) : words.length;
      if (max >= need) {
        const items = scored.filter((x) => x.s === max).map((x) => x.e)
          .sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || a.date.localeCompare(b.date)).slice(0, 3);
        // 같은 이름의 업무(예: '수시 원서접수 확인')가 있으면 근거로 하나 붙인다
        const task = words.length >= 2 && state.data.tasks.find((t) => !roundExcluded(q, t.title) && words.every((w) => squash(t.title).toLowerCase().includes(w)));
        return { kind: 'events', items, task };
      }
    }
    // 2) 달별 업무 목록
    if (month && /할\s*일|업무|챙길|해야/.test(q)) {
      const m = String(Number(month));
      const { list, every } = monthTasks(m);
      if (list.length) return { kind: 'tasks', month: m, items: list, every };
    }
    return null;
  }
  function koDate(iso) {
    const d = new Date(`${iso}T00:00:00`);
    return `${d.getMonth() + 1}월 ${d.getDate()}일(${WEEK[d.getDay()]})`;
  }
  function eventLine(e) {
    const y = e.date.slice(0, 4);
    const days = Math.round((new Date(`${e.date}T00:00:00`) - new Date(new Date().toDateString())) / 86400000);
    const dd = days > 0 ? `D-${days}` : days === 0 ? 'D-day' : '지남';
    return `<b>${esc(e.title)}</b>: ${y}년 ${koDate(e.date)}${e.end ? ` ~ ${koDate(e.end)}` : ''}${e.time ? ` ${esc(e.time)}까지` : ''} <span class="chat-dd">${dd}</span>`;
  }
  // 근거 카드에 보일 일정 날짜: '2027-09-20~2027-09-23' 대신 '9월 20일(월) ~ 9월 23일(목) · 메모'
  function eventWhen(e) {
    return [`${koDate(e.date)}${e.end ? ` ~ ${koDate(e.end)}` : ''}${e.time ? ` ${e.time}` : ''}`, e.note].filter(Boolean).join(' · ');
  }
  function eventDoc(e) {
    return { kind: '일정', title: `${e.date}${e.end ? `~${e.end}` : ''}${e.time ? ` ${e.time}` : ''} ${e.title}`, text: e.note, show: e.title, showText: eventWhen(e), ref: `일정 탭 ${e.id || e.date}`, go: { view: 'year' }, month: String(Number(e.date.slice(5, 7))) };
  }
  function taskDoc(t) {
    return { kind: '업무', title: `${monthShort(t.month)} · ${t.title}`, text: [t.when, t.detail].filter(Boolean).join(' · '), ref: `업무 ${t.id}`, go: { view: 'month', month: t.month }, month: t.month, task: t };
  }
  // 바로 답(AI 아님)을 화면 글로 만든다. 근거는 1~3개만
  function chatDirectHtml(r) {
    if (r.kind === 'events') {
      const src = r.items.map(eventDoc).concat(r.task ? [taskDoc(r.task)] : []).slice(0, 3);
      return `<p class="chat-badge direct">저장된 일정에서 바로 찾은 답 · AI 아님</p>
        <div class="chat-answer">${r.items.map(eventLine).join('<br>')}</div>
        <details class="chat-sources"><summary>근거 ${src.length}개 보기</summary>${src.map((d, i) => chatSourceHtml(d, i + 1)).join('')}</details>`;
    }
    const li = r.items.map((t) => `<li>${t.star ? '<span class="chat-star">★</span> ' : ''}${esc(t.title)}${t.when ? ` <small class="muted">(${esc(t.when)})</small>` : ''}</li>`).join('');
    return `<p class="chat-badge direct">업무 탭에서 바로 찾은 답 · AI 아님</p>
      <div class="chat-answer"><p>${r.month}월 업무 ${r.items.length}개입니다(★ 꼭 챙길 것 먼저).</p><ol class="chat-list">${li}</ol>
      ${r.every.length ? `<p class="muted small">매월 하는 일 ${r.every.length}개(${r.every.map((t) => esc(t.title)).join(', ')})는 따로 있습니다.</p>` : ''}</div>
      <p><button class="chat-go" data-chat-go='${esc(JSON.stringify({ view: 'month', month: r.month }))}'>${r.month}월 업무 화면에서 보기 →</button></p>`;
  }

  // ── AI에 보낼 근거 고르기: 질문과 직접 관련된 것만
  //  이어지는 질문("그중 …") → 바로 앞 답의 항목 + 그 달의 관련 일정
  //  달이 나온 질문 → 그 달 업무(★ 먼저) + 그 달 일정 몇 개
  //  그 밖 → 검색 상위(1등 점수의 40% 이상, 최대 8개)
  function chatFocus(q) {
    const prev = chat.lastSet;
    if (CHAT_FOLLOW.test(q) && prev) {
      const words = chatTerms(q).words.map((w) => squash(w).toLowerCase()).filter((w) => !CHAT_EVENT_STOP.has(w) && w.length >= 2);
      const evs = state.data.events.filter((e) => !roundExcluded(prev.q || q, e.title) && (!prev.month || String(Number(e.date.slice(5, 7))) === prev.month)
        && words.some((w) => eventTitleKey(e).includes(w))).slice(0, 2);
      return { docs: prev.items.map(taskDoc).concat(evs.map(eventDoc)).slice(0, CHAT_AI_SOURCES), set: prev, events: evs };
    }
    const month = (q.match(/(\d{1,2})\s*월/) || [])[1];
    if (month && /할\s*일|업무|챙길|해야|담임/.test(q)) {
      const m = String(Number(month));
      const { list } = monthTasks(m);
      // 그 달 일정은 ★ 중요한 것만 2개까지(정시 모집요강·연휴처럼 담임 업무와 먼 일정은 뺀다)
      const evs = state.data.events.filter((e) => e.star && String(Number(e.date.slice(5, 7))) === m && !roundExcluded(q, e.title)).slice(0, 2);
      const docs = list.slice(0, CHAT_AI_SOURCES - evs.length).map(taskDoc).concat(evs.map(eventDoc));
      return { docs, set: { kind: 'tasks', month: m, items: list, q } };
    }
    return { docs: chatSearch(q, CHAT_AI_SOURCES), set: null };
  }
  // AI가 안 될 때 규칙으로 고른 결과(AI 요약처럼 보이지 않게 'AI 아님'을 붙인다)
  function chatFallbackHtml(q, focus) {
    const count = (/(\d{1,2}|한|두|세|네|다섯)\s*가지/.exec(q) || [])[1];
    const n = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 }[count] || Number(count) || 0;
    // 이어지는 질문 "원서 접수 전에 할 일만" → 기한·시기 글을 보고 접수 시작일 전인지 가린다
    if (CHAT_FOLLOW.test(q) && focus.events && focus.events.length && /전/.test(q)) {
      const start = focus.events[0].date;
      const before = [];
      const unsure = [];
      focus.set.items.forEach((t) => {
        if (t.due && t.due < start) before.push(t);
        else if (/후|직후|말|기간/.test(t.when) || (t.due && t.due >= start)) { /* 접수 중·뒤 */ } else unsure.push(t);
      });
      return `<p class="chat-badge fallback">규칙으로 고른 결과 · AI 아님</p>
        <p>${esc(focus.events[0].title)}(${koDate(start)}) 전에 할 일로 보이는 것:</p>
        ${before.length ? `<ol class="chat-list">${before.map((t) => `<li>${esc(t.title)} <small class="muted">(${esc(t.when || t.due)})</small></li>`).join('')}</ol>` : '<p class="muted">기한으로 확실히 가릴 수 있는 일이 없습니다.</p>'}
        ${unsure.length ? `<p class="muted small">시기가 분명하지 않아 확인이 필요한 일: ${unsure.map((t) => `${esc(t.title)}(${esc(t.when || '시기 미기재')})`).join(', ')}</p>` : ''}`;
    }
    const docs = focus.docs.slice(0, n || 5);
    if (!docs.length) return '<p class="chat-badge fallback">검색 결과 · AI 요약 아님</p><p>등록된 자료에서 찾지 못했습니다. 대학 이름, 학과, 달(예: 9월), \'교직이수\', \'권장과목\' 같은 낱말을 넣어 다시 물어보세요.</p>';
    return `<p class="chat-badge fallback">${n ? `검색 결과 중 앞의 ${docs.length}개 · AI 요약 아님` : '검색 결과 · AI 요약 아님'}</p>${docs.map((d) => chatSourceHtml(d)).join('')}`;
  }

  // AI 상태 한 줄. '이번 질문의 AI 답변'(chat.turn)을 '이전 연결 성공'(서버의 마지막 성공 기록)과 나눠 보여 준다
  function aiStateText() {
    const a = chat.ai;
    const name = chat.provider === 'gemini' ? 'Gemini' : 'Claude';
    const t = chat.turn;
    if (t && t.ok === false) return `${name} · 이번 AI 답변 실패 · 검색 결과 표시 중`;
    if (t && t.ok) return `${name} · 이번 AI 답변 성공 (${t.sec}초)`;
    if (!a || !a.keySet) return `AI 키 설정됨 · ${name}`;
    if (a.lastError) return `AI 연결 오류 · ${name} · ${str(a.lastError.text).split(':')[0]}`;
    if (a.verified) return `${name} · 이전 연결 성공 ${str(a.lastOk).slice(5)}`;
    return `AI 키 설정됨 · ${name} · 연결 확인 전`;
  }
  function chatModeText() {
    const el = $('#chatMode');
    if (!el) return;
    const ai = state.live && chat.provider;
    el.textContent = ai ? (chat.useAi ? aiStateText() : 'AI 정리 꺼둠 · 찾은 자료만') : state.live ? '검색 모드 · 사이트 + 드라이브 폴더' : '검색 모드 · 사이트 자료';
    el.title = el.textContent;
    const tg = $('#chatAiToggle');
    if (tg) { tg.hidden = !ai; tg.setAttribute('aria-pressed', String(chat.useAi)); }
    const dg = $('#chatDigestBtn');
    if (dg) dg.hidden = !state.live;
  }

  // 자료 정리·AI 상태 창: 정리 현황, 대기·실패 자료, 하루 요청 횟수, 단추(지금 정리·실패 자료 다시 시도·연결 시험)
  function chatDigestHtml(res, mode) {
    if (!res.folder) return "<p>드라이브에서 '고3 담임 도우미 챗봇 자료' 폴더를 찾지 못했습니다.</p>";
    const lines = [];
    if (mode === 'run' || mode === 'retry') {
      if (res.busy) lines.push('<p>다른 정리가 진행 중이라 잠시 뒤에 다시 눌러 주세요.</p>');
      else {
        if (mode === 'retry') lines.push(`<p>실패·대기 자료 ${res.reset || 0}개를 다시 시도했습니다.</p>`);
        if (res.processed && res.processed.length) {
          lines.push(`<p>이번에 정리한 파일 ${res.processed.length}개</p>`);
          // 성공하면 어떤 방식으로 읽었는지(구글 변환·AI)와 글자 수를 함께 보여 준다
          lines.push(res.processed.map((p) => `<p class="chat-src-text">${p.ok ? '✓' : p.saved ? '△' : '✗'} ${esc(p.name)}${p.ok ? `${p.how ? ` · ${esc(p.how)}` : ''}${p.chars ? ` · ${Number(p.chars).toLocaleString('ko-KR')}자` : ''}` : ` · ${esc(p.err || '')}${p.retry ? ' (다음 실행에서 다시 시도)' : ''}`}</p>`).join(''));
        } else lines.push('<p>새로 정리할 파일이 없었습니다.</p>');
      }
    }
    const failed = res.failed || [];
    const waiting = res.waitingList || [];
    lines.push(`<p>정리 끝남 <b>${res.done || 0}</b> · 할 차례 <b>${res.todo || 0}</b> · 다시 시도 대기 <b>${res.waiting || 0}</b> · 실패 <b>${res.failedCount != null ? res.failedCount : failed.length}</b>${res.summaryWaiting ? ` · AI 요약 대기 <b>${res.summaryWaiting}</b>` : ''}${res.running ? ' · <b>지금 정리 중</b>' : ''}</p>`);
    if (res.summaryWaiting) lines.push('<p class="chat-src-ref">AI 요약 대기 중인 자료도 원문 글자는 이미 검색됩니다. 요약은 1시간마다 도는 자동 정리 때 붙습니다(AI 응답이 오래 걸려 이 단추로는 하지 않음).</p>');
    if (mode === 'status') {
      if (waiting.length) lines.push(waiting.map((w) => `<p class="chat-src-text">⏳ ${esc(w.name)} · ${esc(w.err)} · ${w.tries}번째 실패, ${esc(w.next)}에 다시 시도</p>`).join(''));
      if (failed.length) lines.push(failed.map((f) => `<p class="chat-src-text">✗ ${esc(f.name)} · ${esc(f.err)}</p>`).join(''));
    }
    if (!res.provider) lines.push('<p class="chat-note-line">AI 키가 없어 사진과 글자가 뽑히지 않는 PDF는 읽지 못합니다. 글자 PDF·워드·엑셀·파워포인트·시트는 AI 없이도 정리됩니다.</p>');
    const a = res.ai;
    if (a && a.keySet) {
      chat.ai = a;
      lines.push(`<p class="chat-src-ref">${esc(aiStateText())}${a.model ? ` · 모델 ${esc(a.model)}` : ''}</p>`);
      lines.push(`<p class="chat-src-ref">오늘 AI 요청: 다람이 ${a.chat.used}/${a.chat.limit} · 자료 정리 ${a.digest.used}/${a.digest.limit}. 이 사이트가 세는 요청 횟수 제한이며 비용 상한이 아닙니다. 요금·무료 한도는 AI Studio에서 확인하세요.</p>`);
      chatModeText();
    }
    lines.push(`<p class="chat-src-ref">${res.trigger ? '1시간마다 자동으로 정리합니다.' : '자동 정리가 아직 켜져 있지 않습니다(Apps Script에서 setupAutoDigest 한 번 실행).'} 정리본은 폴더 안 '자동 정리(다람이)'에 쌓입니다. PDF·워드·엑셀 등은 구글 변환으로 원문 글자를 통째로 뽑고(AI 요청 없음), 요약을 만들 때만 문서 앞부분 글자를 AI로 보냅니다. 사진과 글자가 뽑히지 않는 PDF는 파일 전체가 AI 회사로 보내집니다. 보내면 안 되는 파일은 넣지 말거나 이름 앞에 [AI 제외]를 붙이세요.</p>`);
    const btns = [];
    if (res.todo) btns.push('<button class="btn" data-chat-digest="run">지금 정리하기</button>');
    if (waiting.length || failed.length || res.waiting || res.failedCount) btns.push('<button class="btn" data-chat-digest="retry">실패 자료 다시 시도</button>');
    if (res.provider) btns.push('<button class="btn" data-chat-digest="test">AI 연결 시험</button>');
    if (btns.length) lines.push(`<p class="chat-btns">${btns.join(' ')} <small class="muted">정리는 한 번에 1분 남짓 걸립니다</small></p>`);
    return lines.join('');
  }
  function chatTestHtml(res) {
    if (res.status) { chat.ai = res.status; chatModeText(); }
    const ok = res.result === 'ok';
    // 답변에 쓰는 모델과 걸린 시간을 함께 보여 준다(5초 안팎이면 정상, 20초를 넘으면 모델을 바꿔 볼 만하다)
    const took = res.ms != null ? ` · ${(res.ms / 1000).toFixed(1)}초` : '';
    return `<p>${ok ? '✓' : '✗'} AI 연결 시험: <b>${esc(res.message)}</b>${res.model ? ` <small class="muted">(${esc(res.model)}${took})</small>` : ''}</p>
      ${res.detail ? `<p class="chat-src-text">${esc(res.detail)}</p>` : ''}
      <p class="chat-src-ref">${esc(aiStateText())}. 시험은 이 단추를 누를 때만 아주 짧은 요청 하나를 보냅니다.</p>`;
  }
  async function chatDigest(mode) {
    if (chat.busy) return;
    chat.busy = true;
    const waitText = { status: '자료 폴더 상태를 보는 중…', run: '다람이가 자료 폴더를 정리하는 중… (1분 남짓)', retry: '실패한 자료를 다시 정리하는 중… (1분 남짓)', test: 'AI에 짧은 시험 요청을 보내는 중…' }[mode];
    const msg = chatAdd('bot', `<p class="chat-wait">${waitText}</p>`);
    try {
      if (mode === 'test') msg.innerHTML = chatTestHtml(await api('aiTest', {}, CHAT_TIMEOUT_MS));
      else msg.innerHTML = chatDigestHtml(await api({ status: 'digestStatus', run: 'digest', retry: 'digestRetry' }[mode]), mode);
    } catch (err) {
      msg.innerHTML = `<p class="chat-note-line">요청을 처리하지 못했습니다. (${esc(err.message)}) 11차 Code.gs를 붙여 넣고 새 버전으로 배포했는지 확인해 주세요.</p>`;
    }
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    chat.busy = false;
  }

  // 근거 카드: 원문과 AI 정리본(또는 변환본)을 나눠 표시하고, 정리본이면 원문 링크도 함께 단다
  function chatSourceHtml(d, n) {
    const links = [];
    if (d.url) links.push(`<a class="chat-go" href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener">${d.srcUrl ? '정리본 열기' : '문서 열기'} ↗</a>`);
    if (d.srcUrl) links.push(`<a class="chat-go" href="${esc(safeUrl(d.srcUrl))}" target="_blank" rel="noopener">원문 열기 ↗</a>`);
    if (!d.url && d.go) links.push(`<button class="chat-go" data-chat-go='${esc(JSON.stringify(d.go))}'>화면에서 보기 →</button>`);
    // 화면용 글: 일정은 사람이 읽는 날짜로, 권장과목은 '반영: … / 비고: …'를 한 줄씩 나눠 보여 준다
    const body = d.snip || d.showText || d.text || '';
    const cut = esc(body.length > 260 ? `${body.slice(0, 260)}…` : body);
    const bodyHtml = d.kind === '권장과목' ? cut.split(' / ').map((p) => p.replace(/^(핵심|권장|반영|비고|확인 필요):/, '<b>$1</b>')).join('<br>') : cut;
    // 업무 번호(m09-02)·일정 이름표 같은 내부 표시는 화면에 내보내지 않는다('화면에서 보기'로 충분)
    const ref = d.kind === '업무' || d.kind === '일정' ? '' : d.ref || '';
    return `<div class="chat-src">${n ? `<span class="chat-n">${n}</span>` : ''}<div>
      <p class="chat-src-head"><span class="chat-kind${d.ai ? ' ai' : ''}">${esc(d.kind)}</span><b>${esc(d.show || d.title)}</b></p>
      ${bodyHtml ? `<p class="chat-src-text">${bodyHtml}</p>` : ''}
      <p class="chat-src-ref">${esc(ref)} ${links.join(' ')}</p>
      ${d.ai ? '<p class="chat-src-ref">AI가 원문을 옮긴 정리본이라 틀릴 수 있습니다. 원문을 확인하세요.</p>' : ''}</div></div>`;
  }

  // AI 답은 믿지 않는 글로 다룬다: 먼저 이스케이프한 뒤 문단·목록·굵게·근거 번호만 꾸민다
  function chatInline(t, count) {
    return t
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,]|$)/g, '$1$2') // *기울임*은 별표만 뗀다
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[(\d{1,2})\]/g, (m, n) => (Number(n) >= 1 && Number(n) <= count ? `<button type="button" class="chat-cite" data-chat-cite="${n}" aria-label="근거 ${n} 보기">${n}</button>` : m));
  }
  // 줄마다 보고 문단·번호 목록·점 목록·작은 제목으로 나눈다(예전에는 줄바꿈만 넣어 목록이 한 덩어리로 보였다)
  function chatAnswerHtml(text, count) {
    const out = [];
    let para = [];
    const flush = () => { if (para.length) { out.push(`<p>${para.join('<br>')}</p>`); para = []; } };
    // '**제목**: 설명' 꼴이면 제목을 한 줄로 올린다
    const item = (body) => {
      const h = chatInline(body, count);
      const m = /^<b>(.+?)<\/b>\s*[:：]\s*(.+)$/.exec(h);
      return m ? `<b class="chat-li-t">${m[1]}</b>${m[2]}` : h;
    };
    esc(text).split('\n').forEach((raw) => {
      const line = raw.trim();
      if (!line) { flush(); return; }
      const sub = /^(\s{2,}|\t)/.test(raw) ? ' sub' : '';
      let m = /^(\d{1,2})[.)]\s+(.*)$/.exec(line);
      if (m) { flush(); out.push(`<div class="chat-li${sub}"><span class="chat-li-n">${m[1]}. </span><span>${item(m[2])}</span></div>`); return; }
      m = /^[-*•]\s+(.*)$/.exec(line);
      if (m) { flush(); out.push(`<div class="chat-li${sub}"><span class="chat-li-n">• </span><span>${item(m[1])}</span></div>`); return; }
      m = /^#{1,4}\s+(.*)$/.exec(line);
      if (m) { flush(); out.push(`<p class="chat-h">${chatInline(m[1], count)}</p>`); return; }
      para.push(chatInline(line, count));
    });
    flush();
    return out.join('');
  }

  function chatAdd(role, html) {
    const log = $('#chatLog');
    const el = document.createElement('div');
    el.className = `chat-msg ${role}`;
    el.innerHTML = html;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  // 개수를 요청했는데("세 가지로") AI가 더 많이 적었으면 앞의 그 개수만 남긴다
  function chatCount(q) {
    const m = /(\d{1,2}|한|두|세|네|다섯)\s*(가지|개)/.exec(q);
    return m ? ({ 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 }[m[1]] || Number(m[1]) || 0) : 0;
  }
  function trimToCount(text, n) {
    if (!n) return text;
    const lines = text.split('\n');
    let seen = 0;
    const out = [];
    for (const line of lines) {
      if (/^\s*(\d{1,2}[.)]|[-*•])\s+/.test(line) && ++seen > n) break;
      out.push(line);
    }
    return out.join('\n').trim();
  }
  function secText(ms) { return `${(ms / 1000).toFixed(1)}초`; }
  // 걸린 시간 한 줄(서버가 잰 시간 + 브라우저에서 잰 전체 시간). 질문 내용은 들어가지 않는다
  function timingHtml(timing, totalMs) {
    const t = timing || {};
    const parts = [];
    if (t.searchMs != null) parts.push(`자료 찾기 ${secText(t.searchMs)}`);
    if (t.aiMs != null) parts.push(`AI ${secText(t.aiMs)}`);
    if (t.totalMs != null) parts.push(`서버 전체 ${secText(t.totalMs)}`);
    parts.push(`화면까지 ${secText(totalMs)}`);
    // 서버를 거치지 않은 바로 답은 걸린 시간을 보이지 않는다. 그 밖에는 한 줄로 접어 두고 누르면 나눠서 보인다
    if (!timing && totalMs < 1000) return '';
    return `<details class="chat-time"><summary>${secText(totalMs)} 걸림</summary>${parts.join(' · ')}</details>`;
  }
  function chatBusyUi(busy) {
    const btn = $('.chat-form button[type="submit"]');
    if (btn) { btn.disabled = busy; btn.textContent = busy ? '답 기다리는 중' : '보내기'; }
    document.querySelectorAll('[data-chat-retry]').forEach((b) => { b.disabled = busy; });
  }

  // 서버가 드라이브 자료 폴더에서 찾아 준 문단을 화면용 근거로 바꾼다
  function folderDocs(list) {
    return (list || []).map((h) => ({
      kind: h.ai ? 'AI 정리본' : h.srcUrl ? '원문 변환' : '참고자료', title: str(h.title), text: str(h.text), snip: str(h.snip), ref: str(h.ref), url: str(h.url), srcUrl: str(h.srcUrl), ai: !!h.ai,
    }));
  }
  // 바로 답한 질문도 드라이브 자료 폴더를 뒤에서 찾아 본다(답은 이미 보여 줬으므로 기다리게 하지 않고, AI도 쓰지 않는다).
  // 맞는 문단이 있으면 답 아래에 접어서 붙인다
  function chatFolderExtra(q, el) {
    api('chat', { question: q, ai: false }, 30000).then((res) => {
      const docs = folderDocs(res.folder).slice(0, 3);
      if (!docs.length || !el.isConnected) return;
      const box = document.createElement('details');
      box.className = 'chat-sources chat-drive';
      box.innerHTML = `<summary>드라이브 자료에서 찾은 내용 ${docs.length}개</summary>${docs.map((d) => chatSourceHtml(d)).join('')}`;
      el.appendChild(box);
    }).catch(() => { /* 폴더를 못 찾아도 바로 답은 그대로 둔다 */ });
  }

  // opts.retry: '다시 시도' 단추로 같은 질문을 다시 보냄(질문 말풍선을 또 만들지 않고 그 답 자리를 바꾼다)
  async function chatAsk(q, opts) {
    q = str(q).trim();
    // 답을 기다리는 동안에는 새 질문·다시 시도를 받지 않는다(같은 요청이 두 번 가지 않게)
    if (!q || chat.busy) return;
    chat.busy = true;
    chatBusyUi(true);
    const t0 = performance.now();
    const retry = !!(opts && opts.el);
    if (!retry) chatAdd('user', esc(q));
    const wait = retry ? opts.el : chatAdd('bot', '<p class="chat-wait">다람이가 자료를 찾는 중…</p>');
    const notes = [];
    // 학번·전화번호처럼 보이는 숫자나 메일 주소가 있으면 서버·AI로 보내지 않고, 이후 대화 기록에도 넣지 않는다
    const personal = PERSONAL_RE.test(q);
    if (personal) notes.push(`학번·전화번호처럼 보이는 숫자나 메일 주소가 있어 ${state.live ? '서버와 AI로 보내지 않고 ' : ''}사이트 자료만 찾았습니다. 이 질문은 다음 대화에도 함께 보내지 않습니다. 숫자 모양만 자동으로 걸러지며 학생 이름은 걸러지지 않으니 이름도 적지 마세요.`);
    if (/교직/.test(q) && !state.kyojik.length) notes.push('교직이수 자료는 학년 코드로 시트에 연결해야 찾을 수 있습니다.');
    const finish = (html) => {
      if (notes.length) html += `<p class="chat-note-line">${notes.map(esc).join('<br>')}</p>`;
      wait.innerHTML = html;
      chatModeText();
      // 답이 길어도 첫머리부터 읽게, 맨 아래가 아니라 질문 말풍선 위치로 맞춘다
      const log = $('#chatLog');
      const anchor = (!retry && wait.previousElementSibling) || wait;
      log.scrollTop += anchor.getBoundingClientRect().top - log.getBoundingClientRect().top - 12;
      chat.busy = false;
      chatBusyUi(false);
    };

    // 1) 저장된 데이터로 바로 답할 수 있으면 AI·서버를 거치지 않는다
    const direct = chatDirect(q);
    if (direct) {
      chat.turn = { direct: true };
      chat.lastSet = direct.kind === 'tasks' ? { kind: 'tasks', month: direct.month, items: direct.items, q } : null;
      finish(chatDirectHtml(direct) + timingHtml(null, performance.now() - t0));
      if (state.live && !personal) chatFolderExtra(q, wait);
      return;
    }

    // 2) 질문과 직접 관련된 자료만 골라 AI에 보낸다
    const focus = chatFocus(q);
    const local = focus.docs;
    if (!CHAT_FOLLOW.test(q)) chat.lastSet = focus.set;
    const useAi = !!(state.live && !personal && chat.provider && chat.useAi);
    if (!state.live || personal) {
      chat.turn = null;
      finish(chatFallbackHtml(q, focus) + timingHtml(null, performance.now() - t0));
      return;
    }

    const slow = CHAT_COMPLEX.test(q) || q.replace(/\s+/g, '').length > 60;
    // 기다리는 동안 빈 화면이 되지 않게, 사이트에서 찾은 자료를 먼저 보여 준다(AI 답이 오면 답으로 바꾼다)
    const first = local.slice(0, 3);
    wait.innerHTML = `<p class="chat-wait"><span class="chat-dots" aria-hidden="true"><i></i><i></i><i></i></span> ${useAi ? `AI가 답을 쓰는 중${slow ? ' (꼼꼼히 보는 질문)' : ''}` : '드라이브 폴더도 찾는 중'} · <span class="chat-sec">0초</span></p>
      ${first.length ? `<p class="chat-badge fallback">먼저 찾은 자료 ${first.length}개 · AI 답이 오면 바뀝니다</p>${first.map((d) => chatSourceHtml(d)).join('')}` : ''}`;
    const ticker = setInterval(() => { const s = wait.querySelector('.chat-sec'); if (s) s.textContent = `${Math.round((performance.now() - t0) / 1000)}초`; }, 1000);
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    let res = null;
    let failText = '';
    try {
      res = await api('chat', {
        question: q, ai: useAi,
        sources: local.map((d) => ({ kind: d.kind, title: d.title, text: str(d.text).slice(0, CHAT_AI_TEXT), ref: d.ref })),
        // AI 전송용 기록만 보낸다(바로 앞 한 번의 질문과 답)
        history: chat.history.slice(-2),
      }, CHAT_TIMEOUT_MS);
    } catch (err) { failText = err.message; }
    clearInterval(ticker);
    const totalMs = performance.now() - t0;

    if (res && res.blocked) notes.push('서버가 개인정보로 보이는 내용을 찾아 처리하지 않았습니다.');
    const folder = folderDocs(res && res.folder);
    if (res && res.folderNote) notes.push(str(res.folderNote));
    const answer = res ? trimToCount(str(res.answer), chatCount(q)) : '';
    const timing = res && res.timing;

    if (answer) {
      chat.turn = { ok: true, sec: (totalMs / 1000).toFixed(1) };
      if (chat.ai) { chat.ai.verified = true; chat.ai.lastError = null; chat.ai.lastOk = '방금'; }
      // 번호는 서버로 보낸 순서(사이트 자료 → 폴더 문단)와 같다. 근거는 1~3개만 아래에 둔다
      const all = local.concat(folder);
      const cited = [...new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])))].filter((n) => n >= 1 && n <= all.length);
      const shown = (cited.length ? cited : all.map((_, i) => i + 1)).slice(0, 3);
      chat.history.push({ role: 'user', text: q }, { role: 'bot', text: answer });
      chat.history = chat.history.slice(-4);
      finish(`<p class="chat-badge ai">AI 답변 · ${chat.provider === 'gemini' ? 'Gemini' : 'Claude'}</p>
        <div class="chat-answer">${chatAnswerHtml(answer, all.length)}</div>
        ${shown.length ? `<details class="chat-sources"><summary>근거 ${shown.length}개 보기</summary>${shown.map((n) => chatSourceHtml(all[n - 1], n)).join('')}</details>` : ''}
        ${timingHtml(timing, totalMs)}`);
      return;
    }

    // AI 답이 없음: AI를 껐거나, 이번 요청이 실패(시간 초과·한도·오류)
    let html = '';
    if (useAi && !(res && res.blocked)) {
      chat.turn = { ok: false };
      const why = failText ? (/늦어/.test(failText) ? `${CHAT_TIMEOUT_MS / 1000}초 안에 답이 오지 않음` : `서버 연결 실패: ${failText}`)
        : res.quota ? '오늘 이 사이트의 AI 질문 횟수 한도를 다 씀' : res.aiError ? str(res.aiError) : 'AI가 빈 답을 보냄';
      html += `<p class="chat-badge fail">이번 AI 답변 실패 · 검색 결과 표시 중</p><p class="muted small">${esc(why)}</p>`;
      if (res && res.aiError) api('aiStatus').then((s) => { chat.ai = s.ai; chatModeText(); }).catch(() => {});
    } else chat.turn = null;
    html += chatFallbackHtml(q, focus);
    if (folder.length) html += `<p class="muted small">드라이브 폴더에서 찾은 자료</p>${folder.slice(0, 3).map((d) => chatSourceHtml(d)).join('')}`;
    if (chat.turn && chat.turn.ok === false) html += `<p><button class="btn chat-retry" data-chat-retry="${esc(q)}">다시 시도</button></p>`;
    html += timingHtml(timing, totalMs);
    finish(html);
  }

  function chatGo(go) {
    if (go.view === 'subj') {
      state.subj.mode = go.mode || 'rec';
      if (go.mode === 'kyojik') state.kj.query = go.query || '';
      else { state.subj.query = go.query || ''; state.subj.region = ''; state.subj.univ = ''; state.subj.limit = 40; }
    }
    if (go.view === 'res') state.resQuery = go.query || '';
    if (go.view === 'month' && go.month) { state.month = go.month; state.open.clear(); }
    if (window.matchMedia('(max-width: 719px)').matches) chatOpen(false);
    switchView(go.view);
  }

  function chatOpen(open) {
    const panel = $('#chatPanel');
    panel.hidden = !open;
    $('#chatFab').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('chat-open', open);
    if (open) { chatModeText(); $('#chatInput').focus(); } else $('#chatFab').focus();
  }

  function setupChat() {
    const fab = document.createElement('button');
    fab.id = 'chatFab';
    fab.className = 'chat-fab';
    fab.setAttribute('aria-expanded', 'false');
    fab.setAttribute('aria-controls', 'chatPanel');
    fab.setAttribute('aria-label', '다람이에게 물어보기 (자료 도우미)');
    fab.innerHTML = `<span class="chat-fab-bubble" aria-hidden="true">궁금한 거 물어보세요!</span><span class="chat-fab-char">${squirrelSvg('fab')}</span>`;
    const panel = document.createElement('section');
    panel.id = 'chatPanel';
    panel.className = 'chat-panel';
    panel.hidden = true;
    panel.setAttribute('aria-label', '다람이 자료 도우미');
    panel.innerHTML = `
      <header class="chat-head">
        <span class="chat-avatar">${squirrelSvg('head')}</span>
        <div><b>다람이 · 자료 도우미</b><small id="chatMode"></small></div>
        <button id="chatDigestBtn" class="chat-toggle" hidden title="드라이브 자료 폴더의 PDF·워드 등을 AI가 읽어 둔 상태를 봅니다">자료 정리</button>
        <button id="chatAiToggle" class="chat-toggle" aria-pressed="true" hidden title="끄면 AI 없이 찾은 자료만 보여 줍니다">AI 정리</button>
        <button class="chat-x" data-chat-close aria-label="자료 도우미 닫기">×</button>
      </header>
      <div id="chatLog" class="chat-log" aria-live="polite">
        <div class="chat-msg bot chat-hello">
          <span class="chat-hello-char">${squirrelSvg('hello')}</span>
          <p class="chat-hello-title">안녕하세요, 다람이예요!</p>
          <p>선생님들이 모아 둔 자료에서 도토리 줍듯 찾아 드릴게요. 업무·일정·자료실·권장과목${state.live ? '·교직이수·드라이브 폴더' : ''} 자료를 찾을 수 있어요.</p>
          <p class="chat-ex-label">이렇게 물어보세요</p>
          <div class="chat-ex">${CHAT_EXAMPLES.map((e) => `<button data-chat-ex>${esc(e)}</button>`).join('')}</div></div>
      </div>
      <form class="chat-form">
        <label class="sr-only" for="chatInput">질문</label>
        <textarea id="chatInput" rows="1" placeholder="궁금한 것을 물어보세요 (Enter 보내기)"></textarea>
        <button type="submit" class="btn dark">보내기</button>
      </form>
      <p class="chat-foot">학생 이름·학번·연락처는 적지 마세요. 학번·전화번호 같은 숫자 모양만 자동으로 걸러지고 이름은 걸러지지 않습니다. 답은 등록된 자료에 근거하며 대학 모집요강 원문을 꼭 확인하세요.</p>`;
    document.body.append(fab, panel);

    fab.addEventListener('click', () => chatOpen(panel.hidden));
    const input = panel.querySelector('#chatInput');
    // 답을 기다리는 중이면 입력한 글을 지우지 않고 그대로 둔다(보내기 단추도 꺼져 있음)
    const send = () => { if (chat.busy) return; const q = input.value; input.value = ''; input.style.height = ''; chatAsk(q); };
    panel.querySelector('.chat-form').addEventListener('submit', (ev) => { ev.preventDefault(); send(); });
    input.addEventListener('keydown', (ev) => {
      // 한글 조합 중의 Enter는 글자 확정이므로 보내지 않는다
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); send(); }
      if (ev.key === 'Escape') chatOpen(false);
    });
    input.addEventListener('input', () => { input.style.height = ''; input.style.height = `${Math.min(input.scrollHeight, 120)}px`; });
    panel.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-chat-close]')) { chatOpen(false); return; }
      const cite = ev.target.closest('[data-chat-cite]');
      if (cite) {
        const box = cite.closest('.chat-msg').querySelector('.chat-sources');
        if (box) { box.open = true; box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        return;
      }
      const ex = ev.target.closest('[data-chat-ex]');
      if (ex) { chatAsk(ex.textContent); return; }
      const rt = ev.target.closest('[data-chat-retry]');
      if (rt) { chatAsk(rt.dataset.chatRetry, { el: rt.closest('.chat-msg') }); return; }
      const go = ev.target.closest('[data-chat-go]');
      if (go) { try { chatGo(JSON.parse(go.dataset.chatGo)); } catch (e) { /* 무시 */ } return; }
      const tg = ev.target.closest('#chatAiToggle');
      if (tg) { chat.useAi = !chat.useAi; chatModeText(); return; }
      if (ev.target.closest('#chatDigestBtn')) { chatDigest('status'); return; }
      const dbtn = ev.target.closest('[data-chat-digest]');
      if (dbtn) chatDigest(dbtn.dataset.chatDigest);
    });
    chatModeText();
  }

  // ───────── 시작

  // 자동 점검용: 주소에 ?test 가 있을 때만 내부 함수를 꺼내 둔다
  if (new URLSearchParams(location.search).has('test')) {
    window.__hrTest = { state, renderAdmin, adminSave, adminDelete, adminLogin, nextTaskId, parseReq, parseRoster, renderSusi, setSusiStep, SUSI_STEPS, susiCsv, renderSelf, saveSelf, SELF_ITEMS, checkClassAuth, setClsCode, exportSusiCsv, evaluate, normRec, pickColumn, parseTable, pendingLocal, uploadPending, saveEntry, scope, render, chat, chatSearch, chatAsk, chatModeText, chatDirect, chatFocus, switchView };
  }
  if (location.hash !== `#${state.view}`) history.replaceState(null, '', `#${state.view}`);
  render();
  setupChat();
  window.__hrReady = true;
  (async () => {
    if (!SCRIPT_URL) return;
    await loadSheet();
    await goLive(true);
    render();
  })();
})();
