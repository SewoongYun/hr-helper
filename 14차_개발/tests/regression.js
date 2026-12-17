/*
 * 14차 회귀 테스트(13차 검사에 반 코드·연명부·생기부 점검·단계 개편·엑셀 내보내기·관리자 검사를 더했다) (브라우저에서 regression.html 을 열면 실행)
 *  - 서버(Code.gs): 모의 Google 환경(Properties·Cache·Lock·Drive·Docs·UrlFetch)에서 함수를 직접 부른다
 *  - 사이트(app.js): ../site/index.html?test&offline 를 숨은 iframe으로 열고 fetch를 모의 응답으로 바꾼다
 * 외부 AI나 실제 서버로는 아무 요청도 보내지 않는다. 학번·키 같은 값은 모두 가짜다.
 */
(function () {
  'use strict';

  const CODE_NEW = '../apps-script/Code.gs';
  const CODE_OLD = '../../13차_개발/apps-script/Code.gs';
  const FAKE_KEY = 'TEST-KEY-not-real-0000';

  // ───────── 모의 Google 환경
  function utf8(s) { return new TextEncoder().encode(s).length; }

  function makeEnv() {
    const env = { t: Date.parse('2026-11-09T10:00:00+09:00'), props: {}, cache: {}, lock: { held: false }, fetches: [], aiQueue: [], sleeps: [], docOpens: 0, docs: {}, nextId: 1, cacheThrows: false, onAi: null };
    const FakeDate = class extends Date {
      constructor(...a) { if (a.length) super(...a); else super(env.t); }
      static now() { return env.t; }
    };
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d, tz, f) => f.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes()));

    const PropertiesService = { getScriptProperties: () => ({
      getProperty: (k) => (k in env.props ? env.props[k] : null),
      setProperty: (k, v) => { env.props[k] = String(v); },
      deleteProperty: (k) => { delete env.props[k]; },
      getKeys: () => Object.keys(env.props),
    }) };
    const LockService = { getScriptLock: () => {
      const me = { mine: false };
      me.tryLock = () => { if (env.lock.held) return false; env.lock.held = true; me.mine = true; return true; };
      me.waitLock = (ms) => { if (!me.tryLock(ms)) throw new Error('잠금 대기 시간 초과(' + ms + 'ms)'); };
      me.releaseLock = () => { if (me.mine) { env.lock.held = false; me.mine = false; } };
      return me;
    } };
    // 실제 캐시처럼 항목 하나가 100KB(UTF-8)를 넘으면 오류를 낸다
    const checkVal = (v) => { if (env.cacheThrows) throw new Error('캐시 사용 불가(모의)'); if (utf8(String(v)) > 102400) throw new Error('Argument too large: value'); };
    const CacheService = { getScriptCache: () => ({
      get: (k) => (k in env.cache ? env.cache[k] : null),
      getAll: (keys) => { const o = {}; keys.forEach((k) => { if (k in env.cache) o[k] = env.cache[k]; }); return o; },
      put: (k, v) => { checkVal(v); env.cache[k] = String(v); },
      putAll: (obj) => { Object.keys(obj).forEach((k) => checkVal(obj[k])); Object.assign(env.cache, obj); },
      removeAll: (keys) => keys.forEach((k) => delete env.cache[k]),
    }) };
    const MimeType = { GOOGLE_DOCS: 'application/vnd.google-apps.document', GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet', GOOGLE_SLIDES: 'application/vnd.google-apps.presentation' };

    function file(id, name, mime, opts) {
      opts = opts || {};
      return {
        id, name, mime, updated: opts.updated || 1000, trashed: false, text: opts.text || '', size: opts.size || 1000,
        getId() { return this.id; }, getName() { return this.name; }, getMimeType() { return this.mime; },
        getLastUpdated() { return new Date(this.updated); }, getUrl() { return 'https://drive.example/' + this.id; }, getSize() { return this.size; },
        getBlob() { const self = this; return { getBytes: () => [1, 2, 3], getDataAsString: () => self.text }; },
        setTrashed(v) { this.trashed = v; }, moveTo(f) { f.files.push(this); },
      };
    }
    function folder(name) {
      return {
        name, files: [], subs: [],
        getFiles() { const a = this.files.filter((f) => !f.trashed); let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; },
        getFoldersByName(n) { const s = this.subs.find((x) => x.name === n); let used = false; return { hasNext: () => !!s && !used, next: () => { used = true; return s; } }; },
        createFolder(n) { const s = folder(n); this.subs.push(s); return s; },
      };
    }
    env.top = folder('고3 담임 도우미 챗봇 자료');
    env.file = file;
    env.folderMissing = false;
    const DriveApp = {
      getFoldersByName: () => { if (env.folderMissing) throw new Error('드라이브 오류(모의)'); let used = false; return { hasNext: () => !used, next: () => { used = true; return env.top; } }; },
      getFolderById: () => env.top,
      getFileById: (id) => {
        const all = env.top.files.concat(...env.top.subs.map((s) => s.files));
        return all.find((f) => f.id === id) || { setTrashed() {}, moveTo(f) { const d = env.docs[id]; f.files.push(file(id, d.name, MimeType.GOOGLE_DOCS, { text: d.text })); } };
      },
    };
    const DocumentApp = {
      openById: (id) => {
        env.docOpens++;
        const all = env.top.files.concat(...env.top.subs.map((s) => s.files));
        const f = all.find((x) => x.id === id);
        const d = env.docs[id];
        if (d) return { getId: () => id, getBody: () => ({ getText: () => d.text, setText: (t) => { d.text = t; if (f) f.text = t; } }), saveAndClose() {} };
        if (f) return { getId: () => id, getBody: () => ({ getText: () => f.text, setText: (t) => { f.text = t; } }), saveAndClose() {} };
        throw new Error('문서 없음 ' + id);
      },
      create: (name) => { const id = 'doc' + (env.nextId++); env.docs[id] = { name, text: '' }; return { getId: () => id, getBody: () => ({ setText: (t) => { env.docs[id].text = t; } }), saveAndClose() {} }; },
    };
    const ScriptApp = { getOAuthToken: () => 'tok', getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create: () => {} }) }) }) };
    const Utilities = {
      formatDate: (d, tz, f) => fmt(d, tz, f),
      sleep: (ms) => { env.sleeps.push(ms); env.t += ms; },
      getUuid: () => 'uuid-' + (env.nextId++),
      base64Encode: () => 'QkFTRTY0',
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      // 글자 전체로 해시를 만든 뒤 32바이트로 펼친다(앞부분이 같은 키도 다른 값이 나오게)
      computeDigest: (alg, s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; const out = []; for (let i = 0; i < 32; i++) { h = Math.imul(h ^ i, 16777619) >>> 0; out.push((h & 0xff) - 128); } return out; },
    };
    const Session = { getScriptTimeZone: () => 'Asia/Seoul' };
    const UrlFetchApp = { fetch: (url, opts) => {
      env.fetches.push({ url, body: opts && opts.payload ? String(opts.payload) : '', lockHeld: env.lock.held });
      const isAi = /generativelanguage|anthropic/.test(url);
      if (isAi) {
        if (env.onAi) env.onAi();
        const r = env.aiQueue.length ? env.aiQueue.shift() : { code: 200, text: '모의 답변입니다 [1]' };
        if (r.throw) throw new Error(r.throw);
        const json = r.code === 200 ? (/anthropic/.test(url) ? { content: [{ type: 'text', text: r.text }], stop_reason: 'end_turn' } : { candidates: [{ content: { parts: [{ text: r.text }] } }] }) : { error: { message: r.msg || 'error', status: r.status || '' } };
        return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(json), getHeaders: () => ({}) };
      }
      if (/\/copy$/.test(url)) {
        // 구글 변환 모의: env.convertText 를 주면 변환된 구글 문서에 그 글자가 들어 있고, 주지 않으면 변환본을 열지 못한다(변환 실패)
        const id = 'copy' + (env.nextId++);
        if (env.convertText != null) env.docs[id] = { name: '변환본', text: env.convertText };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ id }), getHeaders: () => ({}) };
      }
      return { getResponseCode: () => 200, getContentText: () => '변환된 글', getHeaders: () => ({}) };
    } };
    // 모의 구글 시트(13차 「학생 진행」 저장 시험용). env.book = { 탭 이름: 2차원 배열(1행이 머리글) }
    //  값은 문자열·불리언·Date만 쓰고, getDisplayValues는 문자열로 돌려준다. env.book이 없으면 예전처럼 '시트 없음'
    function fakeSheet(name) {
      const grid = env.book[name];
      const width = () => grid.reduce((w, r) => Math.max(w, r.length), 0);
      const range = (r, c, nr, nc) => {
        nr = nr || 1; nc = nc || 1;
        const cell = (i, j) => { while (grid.length < r + i) grid.push([]); return [r - 1 + i, c - 1 + j]; };
        const get = (disp) => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => {
          const [y, x] = cell(i, j); const v = grid[y][x];
          return disp ? (v == null ? '' : v instanceof Date ? v.toISOString() : String(v)) : (v == null ? '' : v);
        }));
        const api = {
          getValues: () => get(false), getDisplayValues: () => get(true),
          clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const [y, x] = cell(i, j); grid[y][x] = ''; } return api; },
          getValue: () => get(false)[0][0],
          setValue: (v) => { const [y, x] = cell(0, 0); grid[y][x] = v; return api; },
          setValues: (rows) => { rows.forEach((row, i) => row.forEach((v, j) => { const [y, x] = cell(i, j); grid[y][x] = v; })); return api; },
          setNumberFormat: () => api, setFontWeight: () => api, setBackground: () => api, insertCheckboxes: () => api,
        };
        return api;
      };
      return {
        getRange: range, getLastRow: () => { for (let i = grid.length; i > 0; i--) if ((grid[i - 1] || []).some((v) => v !== '' && v != null)) return i; return 0; },
        getLastColumn: () => width(), setFrozenRows: () => {}, getName: () => name,
        // 14차 관리자: 줄 넣기·지우기
        insertRowAfter: (r) => { grid.splice(r, 0, []); }, deleteRow: (r) => { grid.splice(r - 1, 1); },
      };
    }
    const SpreadsheetApp = {
      openById: () => ({ getSheets: () => [] }),
      flush: () => {},
      getActiveSpreadsheet: () => {
        if (!env.book) throw new Error('시트 없음(모의)');
        return {
          getSheetByName: (n) => (env.book[n] ? fakeSheet(n) : null),
          insertSheet: (n) => { env.book[n] = []; return fakeSheet(n); },
        };
      },
    };
    const ContentService = { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: 1 } };
    env.globals = { Date: FakeDate, PropertiesService, LockService, CacheService, MimeType, DriveApp, DocumentApp, ScriptApp, Utilities, Session, UrlFetchApp, SpreadsheetApp, ContentService };
    // 체크 저장(saveCheck_)이 쓰는 것과 같은 잠금 방식: 공용 잠금을 5초 기다려 잡고 놓는다
    env.simulateCheckSave = () => { const l = LockService.getScriptLock(); l.waitLock(5000); l.releaseLock(); };
    return env;
  }

  // 구글 변환으로 나온 글자 PDF 원문(모의): 빈 줄 없이 줄만 이어지고, '권장과목'은 거의 모든 줄에 있으며 대학·학과는 한 줄에만 있다
  const LONG_PDF = ['2028 모집단위별 반영과목 및 대학별 권장과목 자료집 첫 줄']
    .concat(Array.from({ length: 60 }, (_, i) => `${i + 1}쪽 가상대${i + 1} 인문계열 권장과목 안내: 국어 영어 사회 교과를 고르게 이수하도록 권장과목을 제시하며 필수 기준은 아님. ${'설명 '.repeat(20)}`))
    .concat(['부산대 기계공학 미적분Ⅱ 기하 중 1과목 이상, 물리학 역학과 에너지 이수 권장'])
    .concat(Array.from({ length: 60 }, (_, i) => `${i + 61}쪽 가상대${i + 61} 자연계열 권장과목 안내: 수학 과학 교과를 위계에 맞게 이수하도록 권장과목을 제시함. ${'설명 '.repeat(20)}`))
    .concat(['끝줄 표시 가나다']).join('\n');

  const FN_NAMES = ['adminCheck_', 'adminSave_', 'adminDelete_', 'saveStudentStep_', 'readStudentSteps_', 'readSettings_', 'classCheck_', 'readRoster_', 'saveRoster_', 'readSelfCheck_', 'saveSelfCheck_', 'saveCheck_', 'chat_','chatCountRequest_', 'runDigest_', 'retryDigest_', 'digestStatus_', 'cachedText_', 'searchChatFolder_', 'aiTest_', 'aiStatus_', 'chatThinkLevel_', 'useQuota_', 'digestInfo_'];
  function loadServer(src, env) {
    const names = Object.keys(env.globals);
    const ret = '\nreturn {' + FN_NAMES.map((n) => n + ': typeof ' + n + " === 'function' ? " + n + ' : undefined').join(', ') + '};';
    return new Function(...names, src + ret)(...names.map((n) => env.globals[n]));
  }

  // ───────── 서버 테스트(코드 원문, 환경 → [통과 여부, 설명])
  const serverTests = [
    ['서버: 개인정보로 보이는 질문(학번)은 폴더 검색·AI 모두 하지 않음', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      const r = S.chat_({ question: '학생 30123 상담 기록 정리', ai: true });
      const aiCalls = env.fetches.filter((f) => /generativelanguage/.test(f.url)).length;
      return [r.blocked === true && aiCalls === 0, `blocked=${r.blocked}, AI 요청 ${aiCalls}건`];
    }],
    ['서버: 이전 대화에 섞인 개인정보는 AI 요청에서 빠짐', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      S.chat_({ question: '9월 할 일 알려줘', ai: true, history: [{ role: 'user', text: '학생 30123 상담' }, { role: 'bot', text: '찾지 못함' }] });
      const body = (env.fetches.find((f) => /generativelanguage/.test(f.url)) || {}).body || '';
      return [!!body && body.indexOf('30123') < 0, body ? (body.indexOf('30123') < 0 ? 'AI 요청에 30123 없음' : 'AI 요청에 30123이 들어감') : 'AI 요청이 없음'];
    }],
    ['잠금: 자료 정리가 AI를 기다리는 동안 체크 저장(공용 잠금 5초 대기)이 성공', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.top.files.push(env.file('pdf1', '설명회.pdf', 'application/pdf'));
      let saveOk = null;
      env.onAi = () => { try { env.simulateCheckSave(); saveOk = true; } catch (e) { saveOk = false; } };
      S.runDigest_(75);
      return [saveOk === true, saveOk === null ? 'AI 호출 없음' : saveOk ? '정리 중 체크 저장 성공' : '정리 중 체크 저장 실패(잠금 대기 시간 초과)'];
    }],
    ['실행권: 정리 중 두 번째 실행은 막고, 끝나면 실행권을 풂', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.top.files.push(env.file('pdf1', '설명회.pdf', 'application/pdf'));
      let nested = null;
      env.onAi = () => { env.onAi = null; nested = S.runDigest_(75); };
      S.runDigest_(75);
      const released = !('digestLease' in env.props);
      return [!!nested && nested.busy === true && released, `중복 실행 busy=${nested && nested.busy}, 끝난 뒤 실행권 ${released ? '풀림' : '남음'}`];
    }],
    ['실행권: 중단된 실행의 실행권은 만료 뒤 다시 정리 가능, 오류가 나도 실행권을 풂', (S, env) => {
      env.props.digestLease = JSON.stringify({ id: 'crashed', until: env.t + 1000 });
      const a = S.runDigest_(75);
      env.t += 2000;
      const b = S.runDigest_(75);
      env.folderMissing = true;
      let threw = false;
      try { S.runDigest_(75); } catch (e) { threw = true; }
      const released = !('digestLease' in env.props);
      return [a.busy === true && !b.busy && released, `만료 전 busy=${a.busy}, 만료 후 busy=${!!b.busy}, 오류(${threw ? '예외' : '처리'}) 뒤 실행권 ${released ? '풀림' : '남음'}`];
    }],
    ['재시도: 429가 계속되면 대기로 두었다가 백오프 시간이 지나면 다시 정리', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.top.files.push(env.file('pdf1', '설명회.pdf', 'application/pdf'));
      env.aiQueue = [{ code: 429, status: 'RESOURCE_EXHAUSTED' }, { code: 429 }, { code: 429 }];
      S.runDigest_(75);
      const info1 = JSON.parse(env.props['dg:pdf1'] || '{}');
      const st1 = S.digestStatus_();
      env.t += 6 * 60 * 1000;
      env.aiQueue = [{ code: 200, text: '정리된 글' }];
      S.runDigest_(75);
      const st2 = S.digestStatus_();
      const ok = info1.kind === 'temp' && info1.tries === 1 && st1.waiting === 1 && st2.done === 1;
      return [ok, `1차: kind=${info1.kind}, tries=${info1.tries}, 대기=${st1.waiting}, 요청 안 재시도 ${env.sleeps.length}번 → 6분 뒤: 끝남=${st2.done}`];
    }],
    ['재시도: 형식 오류는 자동 재시도하지 않고, 실패 자료 다시 시도로 다시 함', (S, env) => {
      env.top.files.push(env.file('hwp1', '안내.hwp', 'application/x-hwp'));
      S.runDigest_(75);
      const s1 = S.digestStatus_();
      const again = S.runDigest_(75);
      const retried = S.retryDigest_ ? S.retryDigest_() : null;
      const tried = retried && (retried.processed || []).some((p) => p.name === '안내.hwp');
      return [s1.failedCount === 1 && (again.processed || []).length === 0 && tried, `실패=${s1.failedCount}, 자동 실행 처리=${(again.processed || []).length}, 다시 시도 실행=${tried ? '함' : '안 함'}`];
    }],
    ['재시도: 키 오류(401)는 실패로 두고, 키를 바꾸면 다시 정리', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.top.files.push(env.file('pdf1', '설명회.pdf', 'application/pdf'));
      env.aiQueue = [{ code: 401, status: 'UNAUTHENTICATED' }];
      S.runDigest_(75);
      const s1 = S.digestStatus_();
      env.props.GEMINI_API_KEY = FAKE_KEY + '-new';
      const s2 = S.digestStatus_();
      return [s1.failedCount === 1 && s2.todo === 1, `키 오류 뒤 실패=${s1.failedCount}, 키 변경 뒤 할 차례=${s2.todo}`];
    }],
    ['한도: 자료 정리 하루 요청 한도는 채팅과 따로 세고, 다 쓰면 내일로 미룸', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.props.DIGEST_DAILY_LIMIT = '1';
      env.top.files.push(env.file('pdf1', 'a.pdf', 'application/pdf'), env.file('pdf2', 'b.pdf', 'application/pdf'));
      S.runDigest_(75);
      const st = S.digestStatus_();
      const ai = S.aiStatus_ ? S.aiStatus_() : null;
      return [!!ai && st.done === 1 && st.waiting === 1 && ai.digest.used === 1 && ai.chat.used === 0, ai ? `끝남=${st.done}, 대기=${st.waiting}, 자료 정리 ${ai.digest.used}/${ai.digest.limit}, 채팅 ${ai.chat.used}/${ai.chat.limit}` : 'aiStatus_ 없음'];
    }],
    ['캐시: 한글 4만 자(12만 바이트) 문서도 오류 없이 읽고 다음에는 캐시에서 꺼냄', (S, env) => {
      const d = env.file('doc2', '긴 문서', 'application/vnd.google-apps.document', { text: '가'.repeat(40000) });
      env.top.files.push(d);
      const cache = env.globals.CacheService.getScriptCache();
      let t1 = '';
      let err = '';
      try { t1 = S.cachedText_(d, cache); } catch (e) { err = e.message; }
      const opens = env.docOpens;
      let t2 = '';
      try { t2 = S.cachedText_(d, cache); } catch (e) { err = err || e.message; }
      return [!err && t1.length === 40000 && t2.length === 40000 && env.docOpens === opens, err ? '오류: ' + err : `읽은 글 ${t1.length}자, 두 번째는 ${env.docOpens === opens ? '캐시에서' : '다시 읽음'}`];
    }],
    ['캐시: 캐시 저장이 실패해도 읽은 문서는 검색에 쓰임', (S, env) => {
      env.cacheThrows = true;
      env.top.files.push(env.file('doc3', '학사 일정', 'application/vnd.google-apps.document', { text: '수시 원서 접수 일정은 9월입니다.' }));
      let r = null;
      let err = '';
      try { r = S.searchChatFolder_('수시 원서 접수 일정'); } catch (e) { err = e.message; }
      const n = r ? r.hits.length : 0;
      return [n > 0, err ? '오류: ' + err : `찾은 문단 ${n}개`];
    }],
    ['연결 시험: 인증 오류·모델 오류·한도 초과·정상을 구분하고 키를 돌려주지 않음', (S, env) => {
      if (!S.aiTest_) return [null, 'aiTest_ 없음'];
      env.props.GEMINI_API_KEY = FAKE_KEY;
      const cases = [[{ code: 401, status: 'UNAUTHENTICATED' }, 'auth'], [{ code: 404, msg: 'models/x is not found' }, 'model'], [{ code: 429, status: 'RESOURCE_EXHAUSTED' }, 'quota'], [{ code: 200, text: '확인' }, 'ok']];
      const got = cases.map(([resp, want]) => {
        env.aiQueue = resp.code === 429 ? [resp, resp, resp] : [resp];
        const r = S.aiTest_();
        return r.result === want ? want : want + '≠' + r.result;
      });
      const st = S.aiStatus_();
      const leak = JSON.stringify(st).indexOf(FAKE_KEY) >= 0;
      const ok = got.every((g) => g.indexOf('≠') < 0) && st.verified === true && !!st.lastOk && !leak;
      return [ok, `${got.join(', ')} · 연결 확인됨=${st.verified} · 키 노출=${leak ? '있음' : '없음'}`];
    }],
    ['생각 수준: 단순 질문은 low, 비교·조건 질문은 medium, 속성으로 고정 가능', (S, env) => {
      if (!S.chatThinkLevel_) return [null, 'chatThinkLevel_ 없음'];
      const a = S.chatThinkLevel_('9월에 할 일', 0);
      const b = S.chatThinkLevel_('부산대 경북대 수학교육과 권장과목 차이 비교해 줘', 0);
      const c = S.chatThinkLevel_('수학과 교직이수', 0);
      env.props.GEMINI_THINKING = 'high';
      const d = S.chatThinkLevel_('9월에 할 일', 0);
      return [a === 'low' && b === 'medium' && c === 'low' && d === 'high', `단순=${a}, 비교=${b}, '수학과'=${c}, 고정=${d}`];
    }],
    ['생각 수준(8차): "세 가지로 요약"·"정리"는 단순 요약이라 low', (S) => {
      const a = S.chatThinkLevel_('9월에 담임이 할 일을 세 가지로 요약해 줘', 0);
      const b = S.chatThinkLevel_('그중 원서 접수 전에 할 일만 골라줘', 0);
      return [a === 'low' && b === 'low', `세 가지 요약=${a}, 그중 고르기=${b}`];
    }],
    ['채팅(8차): 429가 와도 같은 모델로 다시 보내지 않고 기다리지도 않음(대체 모델을 끄면 바로 알림)', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.props.GEMINI_FALLBACK_MODEL = 'none';
      env.aiQueue = [{ code: 429, status: 'RESOURCE_EXHAUSTED' }, { code: 200, text: '두 번째' }];
      const r = S.chat_({ question: '9월에 할 일 요약', ai: true, sources: [{ kind: '업무', title: '9월 · 수시 원서접수 확인', text: '확인', ref: '업무 m09-03' }] });
      const aiCalls = env.fetches.filter((f) => /generativelanguage/.test(f.url)).length;
      return [aiCalls === 1 && env.sleeps.length === 0 && !!r.aiError && !r.answer, `AI 요청 ${aiCalls}건, 대기 ${env.sleeps.length}번, aiError=${r.aiError ? '있음' : '없음'}`];
    }],
    ['채팅(11차): 다람이 답변은 빠른 모델(flash-lite)로, 자료 정리는 따로 정한 모델로 보냄. 속성으로 바꿀 수 있음', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      const urls = () => env.fetches.filter((f) => /generativelanguage/.test(f.url)).map((f) => decodeURIComponent(f.url.split('/models/')[1].split(':')[0]));
      S.chat_({ question: '9월에 할 일 요약', ai: true, sources: [] });
      env.top.files.push(env.file('img', '안내.png', 'image/png'));
      S.runDigest_(75);
      env.props.GEMINI_CHAT_MODEL = 'gemini-3.6-flash';
      S.chat_({ question: '9월에 할 일 요약', ai: true, sources: [] });
      const u = urls();
      const st = S.aiStatus_();
      return [u[0] === 'gemini-3.5-flash-lite' && u[1] === 'gemini-3.8-flash' && u[2] === 'gemini-3.6-flash' && st.model === 'gemini-3.6-flash', `답변=${u[0]}, 자료 정리=${u[1]}, 속성으로 바꾼 뒤 답변=${u[2]}, 상태 표시 모델=${st.model}`];
    }],
    ['채팅(11차): 답변 모델이 한도 초과·서버 오류로 금방 실패하면 대체 모델로 한 번만 더 보내 답을 받음', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      const urls = () => env.fetches.filter((f) => /generativelanguage/.test(f.url)).map((f) => decodeURIComponent(f.url.split('/models/')[1].split(':')[0]));
      env.aiQueue = [{ code: 429, status: 'RESOURCE_EXHAUSTED' }, { code: 200, text: '대체 모델의 답 [1]' }];
      const a = S.chat_({ question: '9월에 할 일 요약', ai: true, sources: [] });
      const n1 = urls().length;
      // 둘 다 실패하면 두 번에서 멈추고 실패를 알린다. 키 오류(401)는 대체 모델로 넘기지 않는다
      env.aiQueue = [{ code: 503 }, { code: 503 }, { code: 200, text: '오면 안 됨' }];
      const b = S.chat_({ question: '9월에 할 일 요약', ai: true, sources: [] });
      const n2 = urls().length - n1;
      env.aiQueue = [{ code: 401, status: 'UNAUTHENTICATED' }, { code: 200, text: '오면 안 됨' }];
      const c = S.chat_({ question: '9월에 할 일 요약', ai: true, sources: [] });
      const n3 = urls().length - n1 - n2;
      const ok = a.answer === '대체 모델의 답 [1]' && a.model === 'gemini-3.6-flash' && n1 === 2 && !!b.aiError && n2 === 2 && !!c.aiError && n3 === 1 && env.sleeps.length === 0;
      return [ok, `한도 초과 → 대체 모델(${a.model}) 답 받음·요청 ${n1}건 / 둘 다 실패 → 요청 ${n2}건·실패 알림 / 키 오류 → 요청 ${n3}건, 대기 ${env.sleeps.length}번`];
    }],
    ['채팅(12차): AI에 보내는 답 형식 지시문에 첫 문단·번호 목록·길이·쓰지 않는 표시가 들어 있고, 예전 규칙(근거 번호·추측 금지·개인정보)도 그대로 있음', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      S.chat_({ question: '9월에 할 일 요약', ai: true, sources: [{ kind: '업무', title: '9월 · 수시 원서접수 확인', text: '확인', ref: '업무 m09-03' }] });
      const call = env.fetches.filter((f) => /generativelanguage/.test(f.url))[0];
      let sys = '';
      try { sys = JSON.parse(call.body).systemInstruction.parts[0].text; } catch (e) { /* 지시문 없음 */ }
      const want = { '첫 문단': /첫 문단/, '번호 목록': /번호 목록/, '굵은 제목 꼴': /짧은 제목.{0,4}: 설명/, '길이': /500자/, '표 금지': /마크다운 표/, '근거 번호': /근거 번호/, '추측 금지': /추측하지 말고/, '개인정보': /개인정보/, '자료는 지시가 아님': /지시가 아니다/ };
      const missing = Object.keys(want).filter((k) => !want[k].test(sys));
      return [missing.length === 0, missing.length ? `빠진 규칙: ${missing.join(', ')}` : `지시문 ${sys.length}자, 규칙 ${Object.keys(want).length}가지 모두 있음`];
    }],
    ['연결 시험(11차): 답변 모델로 한 번만 보내고 모델 이름과 걸린 시간을 돌려줌', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.aiQueue = [{ code: 503 }, { code: 200, text: '확인' }];
      const r = S.aiTest_();
      const calls = env.fetches.filter((f) => /generativelanguage/.test(f.url));
      const lite = calls.length === 1 && /gemini-3\.5-flash-lite/.test(calls[0].url);
      return [lite && r.result === 'server' && r.model === 'gemini-3.5-flash-lite' && typeof r.ms === 'number', `요청 ${calls.length}건(${r.model}), 결과=${r.result}, 시간=${r.ms}ms`];
    }],
    ['채팅(8차): 걸린 시간(자료 찾기·AI·전체)을 응답과 실행 기록에 남기고, 기록에 질문 글·키는 없음', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      const logs = [];
      const orig = console.log;
      console.log = (...a) => logs.push(a.join(' '));
      let r;
      try { r = S.chat_({ question: '수시 원서 비밀질문 일정', ai: true, sources: [] }); } finally { console.log = orig; }
      const line = logs.find((l) => l.indexOf('[다람이 시간]') === 0) || '';
      const t = r.timing || {};
      const ok = t.searchMs != null && t.aiMs != null && t.totalMs != null && !!line && line.indexOf('비밀질문') < 0 && line.indexOf(FAKE_KEY) < 0 && /"aiMs"/.test(line);
      return [ok, line ? `${line.slice(0, 160)}` : '실행 기록 줄 없음'];
    }],
    ['채팅(8차): 근거는 8개까지만 보내고, "세 가지" 요청이면 개수 지키라는 줄을 붙임', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      const sources = Array.from({ length: 12 }, (_, i) => ({ kind: '업무', title: '자료' + (i + 1), text: '내용', ref: 'r' + i }));
      S.chat_({ question: '9월에 할 일을 세 가지로 요약해 줘', ai: true, sources });
      const body = (env.fetches.find((f) => /generativelanguage/.test(f.url)) || {}).body || '';
      const n = (body.match(/\[\d+\] \(업무\)/g) || []).length;
      const has = body.indexOf('정확히 3가지') >= 0;
      return [n === 8 && has, `보낸 근거 ${n}개, 개수 줄 ${has ? '있음' : '없음'}`];
    }],
    ['정리(9차): 글자 PDF는 구글 변환으로 원문 전체를 담고, 파일을 AI로 보내지 않음(요약 1번만)', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('pdf1', '권장과목 자료집.pdf', 'application/pdf'));
      const r = S.runDigest_(75);
      S.runDigest_(240, true);   // 자동 정리(요약 포함). 9차 이전 코드는 둘째 인자를 무시하고 첫 실행에서 요약까지 한다
      const ai = env.fetches.filter((f) => /generativelanguage/.test(f.url));
      const sentFile = ai.some((f) => f.body.indexOf('inlineData') >= 0);
      const doc = Object.keys(env.docs).map((k) => env.docs[k]).find((d) => /^\[자동 정리\]/.test(d.name)) || { text: '' };
      const whole = doc.text.indexOf('부산대 기계공학 미적분Ⅱ 기하') >= 0 && doc.text.indexOf('끝줄 표시 가나다') >= 0;
      const p = (r.processed || [])[0] || {};
      return [p.ok === true && !sentFile && ai.length === 1 && whole && /구글 변환/.test(p.how || ''), `처리=${p.ok ? '성공' : '실패 ' + (p.err || '')}, AI 요청 ${ai.length}건(파일 전송 ${sentFile ? '있음' : '없음'}), 원문 처음~끝 ${whole ? '모두 있음' : '빠짐'}, 방식="${p.how || ''}", ${p.chars || 0}자`];
    }],
    ['정리(10차): 원문 정리에는 AI 요청이 없고(단추 실행), 요약은 자동 정리 때 따로 1번 붙음', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('pdf1', '권장과목 자료집.pdf', 'application/pdf'));
      const aiCount = () => env.fetches.filter((f) => /generativelanguage/.test(f.url)).length;
      const doc = () => Object.keys(env.docs).map((k) => env.docs[k]).find((d) => /^\[자동 정리\]/.test(d.name)) || { text: '' };
      const r1 = S.runDigest_(75);
      const a1 = aiCount();
      const saved1 = doc().text.indexOf('끝줄 표시 가나다') >= 0;
      const w1 = r1.summaryWaiting;
      const r2 = S.runDigest_(240, true);
      const a2 = aiCount();
      const hasSum = /\+ AI 요약/.test(doc().text) && doc().text.indexOf('모의 답변입니다') >= 0 && doc().text.indexOf('끝줄 표시 가나다') >= 0;
      return [a1 === 0 && saved1 && r1.done === 1 && w1 === 1 && a2 === 1 && hasSum && r2.summaryWaiting === 0, `단추 실행: AI ${a1}건·원문 저장=${saved1}·끝남=${r1.done}·요약 대기=${w1} → 자동 정리: AI ${a2}건·요약 붙음=${hasSum}·요약 대기=${r2.summaryWaiting}`];
    }],
    ['정리(10차): AI 요약이 계속 실패해도 원문은 끝남·검색됨, 요청은 한 번에 1건씩 3번까지만', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('pdf1', '권장과목 자료집.pdf', 'application/pdf'));
      env.aiQueue = Array.from({ length: 12 }, () => ({ code: 503 }));
      const aiCount = () => env.fetches.filter((f) => /generativelanguage/.test(f.url)).length;
      const r1 = S.runDigest_(240, true);
      const a1 = aiCount();
      const found = S.searchChatFolder_('부산대 기계공학 미적분').hits;
      for (let i = 0; i < 6; i++) { env.t += 7 * 3600000; S.runDigest_(240, true); }
      const st = S.digestStatus_();
      const total = aiCount();
      const ok = a1 === 1 && r1.done === 1 && r1.waiting === 0 && r1.failedCount === 0 && found.length > 0 && total === 3 && st.done === 1 && st.summaryWaiting === 0 && env.sleeps.length === 0;
      return [ok, `첫 실행: AI ${a1}건·끝남=${r1.done}·대기=${r1.waiting}·검색 ${found.length}개 → 6번 더 돌린 뒤: AI 모두 ${total}건, 끝남=${st.done}, 요약 대기=${st.summaryWaiting}`];
    }],
    ['정리(10차): 실행이 강제로 끊겨도 남도록, 느린 요청을 보내기 전에 시도 횟수를 먼저 적어 둠', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      // (가) 변환이 안 되어 AI가 파일을 읽는 경우: AI를 부르는 순간의 기록
      env.top.files.push(env.file('scan', '스캔본.pdf', 'application/pdf'));
      let a = null;
      env.onAi = () => { a = JSON.parse(env.props['dg:scan'] || '{}'); };
      S.runDigest_(75);
      // (나) 요약을 붙이는 경우
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('pdf1', '자료집.pdf', 'application/pdf'));
      let b = null;
      env.onAi = () => { b = JSON.parse(env.props['dg:pdf1'] || '{}'); };
      S.runDigest_(240, true);
      const ok = !!a && a.kind === 'temp' && a.tries === 1 && a.next > env.t - 60000 && !!b && b.sumTries === 1 && b.sum === 'wait' && !b.err;
      return [ok, `파일 읽기 직전 기록: kind=${a && a.kind}, tries=${a && a.tries} · 요약 직전 기록: sumTries=${b && b.sumTries}, sum=${b && b.sum}`];
    }],
    ['정리(10차): 9차에서 요약 실패로 "실패"가 된 PDF와 끊겨서 기록이 없는 PDF를 한 번 다시 정리', (S, env) => {
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('pdf1', '대입상담 자료집.pdf', 'application/pdf'), env.file('pdf2', '권장과목 자료집.pdf', 'application/pdf'));
      env.props['dg:pdf1'] = JSON.stringify({ t: 1000, doc: 'gone', err: '원문 글자는 저장해 검색됩니다. AI 요약만 다시 시도합니다 (한도 초과)', kind: 'temp', tries: 4, next: 0 });
      env.props['dg:pdf2'] = JSON.stringify({ t: 1000, doc: 'gone2', v: 2 });
      const st = S.digestStatus_();
      const r = S.runDigest_(75);
      const again = S.runDigest_(75);
      return [st.todo === 2 && st.failedCount === 0 && r.done === 2 && (again.processed || []).length === 0, `적용 직후 할 차례=${st.todo}·실패=${st.failedCount} → 정리 뒤 끝남=${r.done}, 또 돌리면 처리 ${(again.processed || []).length}개`];
    }],
    ['정리(9차): 14MB 넘는 PDF도 구글 변환이면 정리되고, [AI 제외] PDF는 AI 요청 0건으로 정리', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('big', '대입정보 119.pdf', 'application/pdf', { size: 16 * 1024 * 1024 }), env.file('no', '[AI 제외] 내부 자료.pdf', 'application/pdf'));
      const r = S.runDigest_(75);
      S.runDigest_(240, true);
      const ok2 = (r.processed || []).filter((p) => p.ok).length;
      const ai = env.fetches.filter((f) => /generativelanguage/.test(f.url)).length;
      return [ok2 === 2 && ai === 1, `정리 성공 ${ok2}개, AI 요청 ${ai}건(큰 파일 요약 1번만, [AI 제외]는 0번)`];
    }],
    ['정리(9차): 구글 변환이 안 되는 PDF는 AI로 읽고, 14MB를 넘으면 까닭을 알려 줌', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.top.files.push(env.file('scan', '스캔본.pdf', 'application/pdf'), env.file('bigscan', '큰 스캔본.pdf', 'application/pdf', { size: 16 * 1024 * 1024 }));
      const r = S.runDigest_(75);
      const a = (r.processed || []).find((p) => p.name === '스캔본.pdf') || {};
      const b = (r.processed || []).find((p) => p.name === '큰 스캔본.pdf') || {};
      const sentFile = env.fetches.some((f) => /generativelanguage/.test(f.url) && f.body.indexOf('inlineData') >= 0);
      return [a.ok === true && sentFile && b.ok === false && /14MB/.test(b.err || ''), `스캔본=${a.ok ? 'AI로 읽음' : '실패'}, 큰 스캔본="${b.err || ''}"`];
    }],
    ['정리(9차): 예전 방식(AI 요약)으로 만든 PDF 정리본은 다시 정리 대상이 되고, 사진 정리본은 그대로', (S, env) => {
      env.top.files.push(env.file('pdf1', '자료집.pdf', 'application/pdf'), env.file('img1', '안내.png', 'image/png'));
      env.props['dg:pdf1'] = JSON.stringify({ t: 1000, doc: 'old1' });
      env.props['dg:img1'] = JSON.stringify({ t: 1000, doc: 'old2' });
      const st = S.digestStatus_();
      return [st.todo === 1 && st.done === 1, `할 차례=${st.todo}(PDF), 끝남=${st.done}(사진)`];
    }],
    ['정리(9차): AI 요약이 일시 오류여도 원문 글자는 먼저 저장되어 검색되고, 요약만 다음에 다시 시도', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('pdf1', '권장과목 자료집.pdf', 'application/pdf'));
      env.aiQueue = [{ code: 503 }];
      S.runDigest_(240, true);
      const found = S.searchChatFolder_('부산대 기계공학 미적분').hits;
      env.t += 6 * 60 * 1000;
      S.runDigest_(240, true);
      const st2 = S.digestStatus_();
      const doc = Object.keys(env.docs).map((k) => env.docs[k]).find((d) => /^\[자동 정리\]/.test(d.name)) || { text: '' };
      const hasSum = doc.text.indexOf('모의 답변입니다') >= 0;
      return [found.length > 0 && /부산대/.test(found[0].text) && st2.done === 1 && hasSum, `요약 실패 뒤 검색 ${found.length}개 → 6분 뒤 끝남=${st2.done}, 요약 붙음=${hasSum}`];
    }],
    ['검색(9차): 드문 낱말(대학·학과)이 맞는 묶음이 먼저, 끝 글자가 다른 꼴(기계공학부→기계공학)도 찾고, 요약(AI)과 원문을 구분', (S, env) => {
      env.props.GEMINI_API_KEY = FAKE_KEY;
      env.convertText = LONG_PDF;
      env.top.files.push(env.file('pdf1', '권장과목 자료집.pdf', 'application/pdf'));
      S.runDigest_(75);
      S.runDigest_(240, true);
      const hits = S.searchChatFolder_('부산대 기계공학부 권장과목').hits;
      const first = hits[0] || { text: '', ref: '' };
      const sum = S.searchChatFolder_('모의 답변입니다').hits[0] || {};
      // 근거 카드에 보여 줄 글(snip)은 맞는 줄부터 시작해야 한다(묶음 맨 앞 220자만 보이면 맞는 줄이 안 보이므로)
      const ok = /부산대 기계공학/.test(first.text) && /^… 부산대 기계공학/.test(first.snip || '') && first.ai === false && /원문 변환/.test(first.ref) && sum.ai === true && hits.length <= 4;
      return [ok, `1등 카드 글: "${String(first.snip || first.text).replace(/\s+/g, ' ').slice(0, 40)}…" (${first.ref}), 한 파일에서 ${hits.length}개, 요약 묶음 AI 표시=${sum.ai}`];
    }],
    ['학생 진행(13차): 「학생 진행」 탭을 만들어 반·번호·단계·상태만 저장하고, 다시 읽으면 같은 값', (S, env) => {
      if (!S.saveStudentStep_) return [false, 'saveStudentStep_ 없음(12차 이하 서버)'];
      env.book = {};
      const settings = { classes: ['3-7', '3-8'] };
      const a = S.saveStudentStep_({ cls: '3-7', no: '5', step: 'apply', state: 'done' }, settings);
      const b = S.saveStudentStep_({ cls: '3-7', no: '5', step: 'docs', state: 'na' }, settings);
      const tab = env.book['학생 진행'] || [];
      const read = S.readStudentSteps_();
      const header = (tab[0] || []).join(',');
      const ok = a.ok && b.ok && header === '반,번호,단계,상태,수정 시각' && tab.length === 3 && read.length === 2
        && read.some((r) => r.no === '5' && r.step === 'apply' && r.state === 'done') && read.some((r) => r.step === 'docs' && r.state === 'na')
        && tab[1].length <= 5;
      return [ok, `머리글 "${header}", 줄 ${tab.length - 1}개, 다시 읽은 값 ${read.map((r) => `${r.no}번 ${r.step}=${r.state}`).join(' · ')}`];
    }],
    ['학생 진행(13차): 반 목록에 없는 반·잘못된 번호·단계·상태는 저장하지 않음(이름 같은 글자가 번호 칸에 들어가지 않게)', (S, env) => {
      if (!S.saveStudentStep_) return [false, 'saveStudentStep_ 없음(12차 이하 서버)'];
      env.book = {};
      const settings = { classes: ['3-7'] };
      const bad = [
        { cls: '3-9', no: '1', step: 'apply', state: 'done' },
        { cls: '3-7', no: '홍길동', step: 'apply', state: 'done' },
        { cls: '3-7', no: '0', step: 'apply', state: 'done' },
        { cls: '3-7', no: '1', step: 'memo', state: 'done' },
        { cls: '3-7', no: '1', step: 'apply', state: '상담 내용' },
      ].map((b) => S.saveStudentStep_(b, settings));
      const rows = Math.max(0, (env.book['학생 진행'] || []).length - 1);
      return [bad.every((r) => r.ok === false) && rows === 0, `거절 ${bad.filter((r) => r.ok === false).length}/5, 저장된 줄 ${rows}개`];
    }],
    ['학생 진행(13차): 다른 화면이 먼저 고친 칸은 덮어쓰지 않고 최신 값을 돌려줌', (S, env) => {
      if (!S.saveStudentStep_) return [false, 'saveStudentStep_ 없음(12차 이하 서버)'];
      env.book = {};
      const settings = { classes: ['3-7'] };
      const first = S.saveStudentStep_({ cls: '3-7', no: '2', step: 'csat', state: 'done' }, settings);
      env.t += 60000;
      const other = S.saveStudentStep_({ cls: '3-7', no: '2', step: 'csat', state: 'na', prevAt: first.entry.at }, settings);
      env.t += 60000;
      const stale = S.saveStudentStep_({ cls: '3-7', no: '2', step: 'csat', state: '', prevAt: first.entry.at }, settings);
      const now = S.readStudentSteps_().find((r) => r.no === '2' && r.step === 'csat') || {};
      const ok = first.ok && other.ok && stale.ok === false && stale.conflict === true && stale.entry.state === 'na' && now.state === 'na';
      return [ok, `처음 저장 ${first.ok}, 다른 화면 저장 ${other.ok}, 옛 값으로 저장 시도 → conflict=${stale.conflict}, 시트 값=${now.state}`];
    }],
    // ───── 14차 관리자: 코드 값은 모두 시험용 가짜 글자다
    ['관리자(14차): 관리자 코드가 없거나 틀리면 막고(틀리면 지연), 맞으면 통과. 응답에 관리자 코드 글자를 넣지 않음', (S, env) => {
      if (!S.adminCheck_) return [false, 'adminCheck_ 없음(관리자 기능 전 서버)'];
      env.book = { 설정: [['항목', '값', '설명'], ['반 목록', '3-7', '']] };
      const none = S.adminCheck_({ adminCode: 'x' }, S.readSettings_());
      env.book.설정.push(['관리자 코드', 'test-only-admin', '']);
      const st = S.readSettings_();
      const wrong = S.adminCheck_({ adminCode: 'nope' }, st);
      const right = S.adminCheck_({ adminCode: 'test-only-admin' }, st);
      const save = S.adminSave_({ adminCode: 'nope', kind: 'tasks', isNew: true, item: { id: 'm03-09', month: '3', title: '가짜' } }, st);
      const out = JSON.stringify([none, wrong, right, save]);
      const ok = none.ok === false && /관리자 코드/.test(none.error) && wrong.ok === false && right.ok === true && save.ok === false
        && env.sleeps.length >= 2 && !/test-only-admin/.test(out) && !env.book['업무'];
      return [ok, `코드 없음 ${none.ok}, 틀림 ${wrong.ok}, 맞음 ${right.ok}, 틀린 코드로 저장 ${save.ok}, 지연 ${env.sleeps.length}번, 응답에 코드 ${/test-only-admin/.test(out) ? '있음' : '없음'}`];
    }],
    ['관리자(14차): 새 업무는 같은 달 마지막 줄 아래에, 수정은 그 줄만, 같은 ID 추가·없는 ID 수정·잘못된 날짜는 거절, 삭제는 그 줄만', (S, env) => {
      if (!S.adminSave_) return [false, 'adminSave_ 없음(관리자 기능 전 서버)'];
      const H = ['ID', '월', '분류', '시기', '기한', '업무', '세부 내용', '중요', '자료', '비고'];
      env.book = {
        설정: [['항목', '값', '설명'], ['관리자 코드', 'test-only-admin', '']],
        업무: [H, ['m03-01', '3', '상담', '1주', '', '첫 업무', '', false, '', ''], ['m04-01', '4', '수시', '4월 중', '', '사월 업무', '', false, '', '']],
        일정: [['ID', '시작일', '종료일', '시각', '일정', '구분', '중요', '비고']],
      };
      const st = S.readSettings_();
      const A = { adminCode: 'test-only-admin' };
      const add = S.adminSave_(Object.assign({ kind: 'tasks', isNew: true, item: { id: 'm03-02', month: '3', cat: '연수', title: '새 업무', detail: '=1+1 같은 글자', star: true, due: '2027-03-31' } }, A), st);
      const dup = S.adminSave_(Object.assign({ kind: 'tasks', isNew: true, item: { id: 'm03-02', month: '3', title: '겹침' } }, A), st);
      const edit = S.adminSave_(Object.assign({ kind: 'tasks', isNew: false, item: { id: 'm04-01', month: '4', cat: '수시', title: '고친 제목' } }, A), st);
      const ghost = S.adminSave_(Object.assign({ kind: 'tasks', isNew: false, item: { id: 'm09-99', month: '9', title: '없음' } }, A), st);
      let badDate = '';
      try { S.adminSave_(Object.assign({ kind: 'tasks', isNew: true, item: { id: 'm05-01', month: '5', title: 'x', due: '내일' } }, A), st); } catch (e) { badDate = e.userMessage || e.message; }
      const ev = S.adminSave_(Object.assign({ kind: 'events', isNew: true, item: { id: 'ev-t1', date: '2027-05-20', title: '연수 일정' } }, A), st);
      const order = env.book['업무'].slice(1).map((r) => r[0]).join(',');
      const row2 = env.book['업무'][2];
      const editedTitle = env.book['업무'][3][5];
      const del = S.adminDelete_(Object.assign({ kind: 'tasks', key: 'm03-01' }, A), st);
      const after = env.book['업무'].slice(1).map((r) => r[0]).join(',');
      const ok = add.ok && dup.ok === false && edit.ok && ghost.ok === false && /날짜/.test(badDate) && ev.ok
        && order === 'm03-01,m03-02,m04-01' && row2[5] === '새 업무' && row2[6] === '=1+1 같은 글자' && row2[7] === true
        && editedTitle === '고친 제목' && del.ok && after === 'm03-02,m04-01' && env.book['일정'][1][0] === 'ev-t1';
      return [ok, `순서 ${order} → 삭제 뒤 ${after}, 같은 ID ${dup.ok}, 없는 ID ${ghost.ok}, 잘못된 날짜 「${badDate}」, 일정 추가 ${ev.ok}`];
    }],
    // ───── 14차: 반 코드·연명부·생기부 점검. 코드 값은 모두 시험용 가짜 글자다
    ['반 코드(14차): 설정 탭 「반 코드 3-7」을 읽고, 반 코드가 정해진 반은 맞는 반 코드가 있어야 고침(없는 반은 예전처럼)', (S, env) => {
      if (!S.readSettings_ || !S.classCheck_) return [false, '반 코드 기능 없음(13차 이하 서버)'];
      env.book = { 설정: [['항목', '값', '설명'], ['반 목록', '3-7, 3-8', ''], ['반 코드 3-7', 'test-only-cls-7', '']], 업무: [['ID', '월'], ['m12-01', '12']] };
      const st = S.readSettings_();
      const no = S.saveStudentStep_({ cls: '3-7', no: '1', step: 'apply', state: 'done' }, st);
      const wrong = S.saveStudentStep_({ cls: '3-7', no: '1', step: 'apply', state: 'done', clsCode: 'nope' }, st);
      const rowsBefore = Math.max(0, (env.book['학생 진행'] || []).length - 1);
      const right = S.saveStudentStep_({ cls: '3-7', no: '1', step: 'apply', state: 'done', clsCode: 'test-only-cls-7' }, st);
      const other = S.saveStudentStep_({ cls: '3-8', no: '1', step: 'apply', state: 'done' }, st);
      const chk = S.saveCheck_ ? S.saveCheck_({ cls: '3-7', task: 'm12-01', patch: { done: true }, clsCode: 'nope' }, st) : { ok: false, classCode: true };
      const ok = st.classCodes['3-7'] === 'test-only-cls-7' && !st.classCodes['3-8'] && no.ok === false && no.classCode === true && wrong.ok === false
        && rowsBefore === 0 && right.ok && other.ok && chk.ok === false && chk.classCode === true && env.sleeps.length >= 2;
      return [ok, `반 코드 읽음 ${!!st.classCodes['3-7']}, 코드 없이 ${no.ok}·틀린 코드 ${wrong.ok}(그동안 저장된 줄 ${rowsBefore}), 맞는 코드 ${right.ok}, 코드 없는 반 ${other.ok}, 업무 체크도 막힘 ${chk.classCode === true}, 틀린 코드 지연 ${env.sleeps.length}번`];
    }],
    ['반 코드(14차): 확인 요청은 정해졌는지(set)·맞는지(valid)만 돌려주고 반 코드 글자는 응답에 넣지 않음', (S, env) => {
      if (!S.classCheck_) return [false, 'classCheck_ 없음(13차 이하 서버)'];
      env.book = { 설정: [['항목', '값', '설명'], ['반 목록', '3-7, 3-8', ''], ['반 코드 3-7', 'test-only-cls-7', '']] };
      const st = S.readSettings_();
      const a = S.classCheck_({ cls: '3-7', clsCode: 'test-only-cls-7' }, st);
      const b = S.classCheck_({ cls: '3-7', clsCode: 'x' }, st);
      const c = S.classCheck_({ cls: '3-8' }, st);
      const out = JSON.stringify([a, b, c]);
      const ok = a.set && a.valid && b.set && !b.valid && !c.set && !c.valid && !/test-only-cls-7/.test(out);
      return [ok, `맞는 코드 set=${a.set}·valid=${a.valid}, 틀린 코드 valid=${b.valid}, 코드 없는 반 set=${c.set}, 응답에 코드 글자 ${/test-only/.test(out) ? '있음' : '없음'}`];
    }],
    ['연명부(14차): 반 코드가 없는 반은 이름을 시트에 두지 않고, 틀린 코드는 읽기·쓰기 모두 막음', (S, env) => {
      if (!S.readRoster_) return [false, 'readRoster_ 없음(13차 이하 서버)'];
      env.book = { 설정: [['항목', '값', '설명'], ['반 목록', '3-7, 3-8', ''], ['반 코드 3-7', 'test-only-cls-7', '']] };
      const st = S.readSettings_();
      const noCode = S.saveRoster_({ cls: '3-8', list: [{ no: '1', name: '홍길동' }] }, st);
      const wrongW = S.saveRoster_({ cls: '3-7', clsCode: 'x', list: [{ no: '1', name: '홍길동' }] }, st);
      const wrongR = S.readRoster_({ cls: '3-7', clsCode: 'x' }, st);
      const tab = env.book['연명부'] || [];
      const ok = noCode.ok === false && noCode.noCode === true && wrongW.ok === false && wrongW.classCode === true && wrongR.ok === false && !wrongR.list
        && !JSON.stringify(tab).includes('홍길동');
      return [ok, `코드 없는 반 저장 ${noCode.ok}(noCode=${noCode.noCode}), 틀린 코드 저장 ${wrongW.ok}·읽기 ${wrongR.ok}, 시트에 이름 ${JSON.stringify(tab).includes('홍길동') ? '들어감' : '없음'}`];
    }],
    ['연명부(14차): 맞는 반 코드로 저장하면 그 반 줄만 통째로 바꾸고 다른 반 줄은 그대로, 잘못된 번호·겹친 번호는 뺌', (S, env) => {
      if (!S.saveRoster_) return [false, 'saveRoster_ 없음(13차 이하 서버)'];
      env.book = {
        설정: [['항목', '값', '설명'], ['반 목록', '3-7, 3-8', ''], ['반 코드 3-7', 'test-only-cls-7', ''], ['반 코드 3-8', 'test-only-cls-8', '']],
        연명부: [['반', '번호', '이름'], ['3-8', '1', '박민수'], ['3-7', '9', '옛이름']],
      };
      const st = S.readSettings_();
      const res = S.saveRoster_({ cls: '3-7', clsCode: 'test-only-cls-7', list: [{ no: '2', name: '김철수' }, { no: '1', name: '홍길동' }, { no: '1', name: '겹침' }, { no: '0', name: 'x' }, { no: '가', name: 'y' }] }, st);
      const mine = S.readRoster_({ cls: '3-7', clsCode: 'test-only-cls-7' }, st);
      const theirs = S.readRoster_({ cls: '3-8', clsCode: 'test-only-cls-8' }, st);
      const ok = res.ok && mine.ok && mine.list.map((s) => s.no + s.name).join(',') === '1홍길동,2김철수'
        && theirs.list.map((s) => s.no + s.name).join(',') === '1박민수' && !JSON.stringify(env.book['연명부']).includes('옛이름');
      return [ok, `우리 반 ${mine.list && mine.list.map((s) => s.no + s.name).join('·')}, 다른 반 ${theirs.list && theirs.list.map((s) => s.no + s.name).join('·')}, 예전 줄 ${JSON.stringify(env.book['연명부']).includes('옛이름') ? '남음' : '지워짐'}`];
    }],
    ['생기부 점검(14차): 「생기부 점검」 탭에 반·시점·항목·상태로 저장, 메모는 글자 그대로(수식처럼 보여도), 잘못된 값·긴 메모는 거절', (S, env) => {
      if (!S.saveSelfCheck_) return [false, 'saveSelfCheck_ 없음(13차 이하 서버)'];
      env.book = {};
      const st = { classes: ['3-7'], classCodes: {} };
      const a = S.saveSelfCheck_({ cls: '3-7', point: 'susi', item: 'behavior', state: 'done' }, st);
      const b = S.saveSelfCheck_({ cls: '3-7', point: 'susi', item: 'memo', state: '=1+1 위탁반영 후 마감' }, st);
      const bad = [
        { cls: '3-7', point: 'winter', item: 'behavior', state: 'done' },
        { cls: '3-7', point: 'susi', item: 'name', state: 'done' },
        { cls: '3-7', point: 'susi', item: 'behavior', state: '상담' },
        { cls: '3-7', point: 'susi', item: 'memo', state: '가'.repeat(201) },
      ].map((x) => S.saveSelfCheck_(x, st));
      const read = S.readSelfCheck_();
      const header = ((env.book['생기부 점검'] || [])[0] || []).join(',');
      const memo = read.find((r) => r.item === 'memo') || {};
      const ok = a.ok && b.ok && bad.every((r) => r.ok === false) && header === '반,시점,항목,상태,수정 시각' && read.length === 2
        && read.some((r) => r.item === 'behavior' && r.state === 'done') && memo.state === '=1+1 위탁반영 후 마감';
      return [ok, `머리글 "${header}", 다시 읽은 값 ${read.map((r) => `${r.point}/${r.item}=${r.state}`).join(' · ')}, 거절 ${bad.filter((r) => r.ok === false).length}/4`];
    }],
  ];

  // ───────── 사이트 테스트(iframe)
  function loadSite() {
    return new Promise((resolve, reject) => {
      const f = document.createElement('iframe');
      f.src = '../site/index.html?test&offline&r=' + Date.now();
      f.onload = () => {
        const w = f.contentWindow;
        const t0 = Date.now();
        (function wait() {
          if (w.__hrTest) return resolve(w);
          if (Date.now() - t0 > 8000) return reject(new Error('사이트를 불러오지 못함'));
          setTimeout(wait, 100);
        })();
      };
      document.body.appendChild(f);
    });
  }
  function mockFetch(w, responder) {
    const calls = [];
    w.fetch = async (url, opt) => {
      const body = opt && opt.body ? JSON.parse(opt.body) : {};
      calls.push(body);
      return new w.Response(JSON.stringify(responder(body)), { headers: { 'Content-Type': 'application/json' } });
    };
    return calls;
  }
  const siteTests = [
    ['사이트: 학번 질문은 서버로 보내지 않고, 다음 질문의 이전 대화에도 넣지 않음', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini'; T.chat.history = [];
      const calls = mockFetch(w, () => ({ ok: true, provider: 'gemini', answer: '9월 업무입니다 [1]', folder: [] }));
      await T.chatAsk('학생 30123 상담');
      const first = calls.length;
      await T.chatAsk('9월 할 일 요약해 줘');
      const sent = JSON.stringify(calls.map((c) => c.history || []));
      return [first === 0 && calls.length === 1 && sent.indexOf('30123') < 0, `첫 질문 전송 ${first}건, 다음 질문 전송 ${calls.length - first}건, 이전 대화에 30123 ${sent.indexOf('30123') < 0 ? '없음' : '있음'}`];
    }],
    ['사이트: 메일 주소·전화번호도 막고, 서버가 막은 질문도 기록에 넣지 않음', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini'; T.chat.history = [];
      const calls = mockFetch(w, (b) => (/수상한/.test(b.question) ? { ok: true, blocked: true, folder: [] } : { ok: true, answer: '답 [1]', folder: [] }));
      await T.chatAsk('parent@example.com 으로 안내 보내기');
      await T.chatAsk('010-1234-5678 연락');
      await T.chatAsk('수상한 질문');
      await T.chatAsk('수시 지원 전략 알려줘');
      const last = calls[calls.length - 1] || {};
      const hist = JSON.stringify(last.history || []);
      return [calls.length === 2 && hist.indexOf('수상한') < 0, `서버 전송 ${calls.length}건(메일·전화 차단), 마지막 요청의 이전 대화에 '수상한 질문' ${hist.indexOf('수상한') < 0 ? '없음' : '있음'}`];
    }],
    ['사이트: AI 상태를 연결 확인 전·이전 연결 성공으로 나눠 표시', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini';
      w.document.getElementById('chatFab').click();
      T.chat.ai = { keySet: true, verified: false, lastOk: '', lastError: null };
      T.chatModeText();
      const a = w.document.getElementById('chatMode').textContent;
      T.chat.ai = { keySet: true, verified: true, lastOk: '2026-11-09 14:20', lastError: null };
      T.chatModeText();
      const b = w.document.getElementById('chatMode').textContent;
      return [/연결 확인 전/.test(a) && /이전 연결 성공/.test(b) && /14:20/.test(b), `"${a}" → "${b}"`];
    }],
    ['사이트: 권장과목 카드에 적용 학년도·검증 상태를 보이고, 없는 값은 미확인', async (w) => {
      const T = w.__hrTest;
      T.switchView('subj');
      const prov = w.document.querySelector('.prov');
      const text = prov ? prov.textContent : '';
      const scope = (w.document.querySelector('.scope-chip') || {}).textContent || '';
      return [/2028학년도 대입/.test(text) && /검증 대기/.test(text) && /미확인/.test(text) && !/검증 완료/.test(text) && /2028학년도 대입 기준/.test(scope), `근거 줄: "${text.trim().slice(0, 90)}…" · 범위 표시: "${scope}"`];
    }],
    ['사이트: 다람이 도트 그림이 단추·창 머리·첫 인사에 모두 그려지고 id가 겹치지 않음', async (w) => {
      // 12차까지는 그라데이션 id가 겹쳐 창을 열면 색이 사라지는 문제가 있었다. 13차 도트 그림은 id를 쓰지 않는다
      w.document.getElementById('chatFab').click();
      const ids = [...w.document.querySelectorAll('[id]')].map((g) => g.id);
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
      const counts = ['.chat-fab-char', '.chat-avatar', '.chat-hello-char'].map((q) => w.document.querySelectorAll(`${q} svg.squirrel rect[fill^="#"]`).length);
      const bad = [...w.document.querySelectorAll('svg.squirrel [fill^="url("]')].length;
      return [dup.length === 0 && counts.every((n) => n > 50) && bad === 0, `겹친 id ${dup.length}개, 그림 칸 수(단추·창 머리·첫 인사) ${counts.join('·')}, id에 기대는 색 ${bad}개`];
    }],
    ['사이트(8차): "수시 원서 접수 일정"은 서버·AI 없이 일정으로 바로 답하고 정시·추가모집을 섞지 않음', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini';
      const calls = mockFetch(w, () => ({ ok: true, answer: '안 와야 함' }));
      w.document.getElementById('chatFab').click();
      await T.chatAsk('수시 원서 접수 일정');
      const msg = [...w.document.querySelectorAll('#chatLog .chat-msg.bot')].pop().textContent;
      // 12차부터 답을 보여 준 뒤 드라이브 폴더만 뒤에서 찾는다(ai:false). AI 요청은 여전히 없어야 한다
      const aiCalls = calls.filter((c) => c.ai !== false).length;
      const ok = aiCalls === 0 && /AI 아님/.test(msg) && /9월 20일/.test(msg) && /9월 23일/.test(msg) && !/정시|추가모집/.test(msg);
      return [ok, `AI 요청 ${aiCalls}건, 답: "${msg.replace(/\s+/g, ' ').slice(0, 90)}…"`];
    }],
    ['사이트(9차): 바로 답한 질문도 드라이브 폴더를 뒤에서 찾아(AI 없이) 답 아래에 접어서 붙임', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini';
      const calls = mockFetch(w, (b) => (b.ai === false
        ? { ok: true, folder: [{ title: '기본사항 (원문 변환)', text: '수시모집 원서접수 2027. 09. 20.(월) ~ 09. 23.(목)', ref: '원문 변환 · 기본사항 · 3번째 부분', url: 'https://docs.google.com/document/d/x', srcUrl: 'https://drive.google.com/file/d/y', ai: false }] }
        : { ok: true, answer: '안 와야 함' }));
      w.document.getElementById('chatFab').click();
      await T.chatAsk('수시 원서 접수 일정');
      const el = [...w.document.querySelectorAll('#chatLog .chat-msg.bot')].pop();
      const shownFirst = /AI 아님/.test(el.textContent);
      for (let i = 0; i < 50 && !el.querySelector('.chat-drive'); i++) await new Promise((r) => setTimeout(r, 100));
      const box = el.querySelector('.chat-drive');
      const ok = shownFirst && calls.length === 1 && calls[0].ai === false && !!box && /원문 변환/.test(box.textContent) && !box.open;
      return [ok, `바로 답 먼저=${shownFirst}, 서버 요청 ${calls.length}건(ai=${calls[0] && calls[0].ai}), 드라이브 묶음 ${box ? '붙음(접힘)' : '없음'}`];
    }],
    ['사이트(8차): AI 실패 시 "이번 AI 답변 실패" 표시, "세 가지"면 검색 결과 정확히 3개(AI 아님), 다시 시도 단추', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini';
      T.chat.ai = { keySet: true, verified: true, lastOk: '2026-11-09 09:00', lastError: null };
      mockFetch(w, () => ({ ok: true, provider: 'gemini', aiError: '시간 초과(모의)', folder: [], timing: { searchMs: 100, aiMs: 50000, totalMs: 50200 } }));
      w.document.getElementById('chatFab').click();
      await T.chatAsk('9월에 담임이 할 일을 세 가지로 요약해 줘');
      const el = [...w.document.querySelectorAll('#chatLog .chat-msg.bot')].pop();
      const cards = el.querySelectorAll('.chat-src').length;
      const head = w.document.getElementById('chatMode').textContent;
      const ok = /이번 AI 답변 실패 · 검색 결과 표시 중/.test(el.textContent) && /AI 요약 아님/.test(el.textContent) && cards === 3 && !!el.querySelector('[data-chat-retry]') && /이번 AI 답변 실패/.test(head) && !/이전 연결 성공/.test(head);
      return [ok, `근거 카드 ${cards}개, 머리 줄 "${head}", 다시 시도 단추 ${el.querySelector('[data-chat-retry]') ? '있음' : '없음'}`];
    }],
    ['사이트(8차): 기다리는 동안 다시 시도를 두 번 눌러도 요청은 1번, 질문 말풍선도 늘지 않음', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini';
      let mode = 'fail';
      const calls = [];
      w.fetch = async (url, opt) => {
        calls.push(JSON.parse(opt.body));
        if (mode === 'slow') await new Promise((r) => setTimeout(r, 400));
        const body = mode === 'fail' ? { ok: true, aiError: '모의 실패', folder: [] } : { ok: true, answer: '다시 받은 답입니다 [1]', folder: [] };
        return new w.Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
      };
      w.document.getElementById('chatFab').click();
      await T.chatAsk('9월 할 일 요약해 줘');
      const users = w.document.querySelectorAll('#chatLog .chat-msg.user').length;
      mode = 'slow';
      const btn = w.document.querySelector('[data-chat-retry]');
      btn.click(); btn.click();
      await T.chatAsk('또 다른 질문 요약');
      // 답이 올 때까지 기다린다(브라우저 창이 뒤에 있으면 타이머가 느려져 정해진 시간만 기다리면 어긋난다)
      for (let i = 0; i < 100 && T.chat.busy; i++) await new Promise((r) => setTimeout(r, 100));
      const users2 = w.document.querySelectorAll('#chatLog .chat-msg.user').length;
      const last = [...w.document.querySelectorAll('#chatLog .chat-msg.bot')].pop().textContent;
      // 실패 뒤 AI 상태 새로 고침(aiStatus)은 질문 요청이 아니므로 빼고 센다
      const chats = calls.filter((c) => c.action === 'chat').length;
      const ok = chats === 2 && users === users2 && /다시 받은 답/.test(last) && /AI 답변/.test(last);
      return [ok, `질문 요청 ${chats}건(처음 1 + 다시 시도 1), 질문 말풍선 ${users}→${users2}`];
    }],
    ['사이트(8차): AI가 4개를 답해도 "세 가지"면 3개만, 근거는 1~3개, 이어지는 질문에 그 달 업무를 근거로 보냄', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini'; T.chat.history = [];
      const calls = mockFetch(w, () => ({ ok: true, provider: 'gemini', answer: '요약입니다.\n1. 가 [1]\n2. 나 [2]\n3. 다 [3]\n4. 라 [4]', folder: [] }));
      w.document.getElementById('chatFab').click();
      await T.chatAsk('9월에 담임이 할 일을 세 가지로 요약해 줘');
      const el = [...w.document.querySelectorAll('#chatLog .chat-msg.bot')].pop();
      const items = (el.querySelector('.chat-answer').textContent.match(/\d\. /g) || []).length;
      const cards = el.querySelectorAll('.chat-src').length;
      await T.chatAsk('그중 원서 접수 전에 할 일만 골라줘');
      const follow = calls[1] || {};
      const titles = (follow.sources || []).map((s) => s.title);
      const has9 = titles.filter((t) => /^9월 · /.test(t)).length;
      const hasEvent = titles.some((t) => /수시 원서접수$/.test(t));
      const ok = items === 3 && cards >= 1 && cards <= 3 && has9 >= 5 && hasEvent && (follow.history || []).length === 2;
      return [ok, `답 항목 ${items}개, 근거 ${cards}개 · 이어지는 질문 근거: 9월 업무 ${has9}개, 수시 원서접수 일정 ${hasEvent ? '있음' : '없음'}, 이전 대화 ${(follow.history || []).length}줄`];
    }],
    ['사이트(8차): 대학·학과 이름이 정확히 맞는 권장과목 자료가 맨 앞', async (w) => {
      const T = w.__hrTest;
      const r = T.chatSearch('부산대 수학교육과 권장과목', 8);
      const first = r[0] || {};
      const other = r.filter((d) => d.kind === '권장과목' && !/^부산대/.test(d.title)).length;
      return [/^부산대/.test(first.title || '') && /수학교육과/.test(first.title || '') && other === 0, `1등: "${first.title}", 다른 대학 자료 ${other}개`];
    }],
    ['사이트(11차): AI 답을 기다리는 동안 먼저 찾은 자료를 보여 주고, 답이 오면 답으로 바뀜', async (w) => {
      const T = w.__hrTest; T.state.live = true; T.chat.provider = 'gemini'; T.chat.history = [];
      w.fetch = async () => {
        await new Promise((r) => setTimeout(r, 600));
        return new w.Response(JSON.stringify({ ok: true, provider: 'gemini', answer: '9월은 원서 접수가 중심입니다 [1]', folder: [], timing: { searchMs: 300, aiMs: 2000, totalMs: 2400 } }), { headers: { 'Content-Type': 'application/json' } });
      };
      w.document.getElementById('chatFab').click();
      const done = T.chatAsk('9월 할 일 요약해 줘');
      await new Promise((r) => setTimeout(r, 50));
      const el = [...w.document.querySelectorAll('#chatLog .chat-msg.bot')].pop();
      const during = { cards: el.querySelectorAll('.chat-src').length, label: /먼저 찾은 자료/.test(el.textContent), wait: !!el.querySelector('.chat-wait') };
      await done;
      for (let i = 0; i < 50 && T.chat.busy; i++) await new Promise((r) => setTimeout(r, 100));
      const after = { answer: /원서 접수가 중심/.test(el.textContent), label: /먼저 찾은 자료/.test(el.textContent), badge: /AI 답변/.test(el.textContent) };
      const ok = during.cards >= 1 && during.cards <= 3 && during.label && during.wait && after.answer && !after.label && after.badge;
      return [ok, `기다리는 중: 자료 카드 ${during.cards}개·안내=${during.label} → 답 온 뒤: 답=${after.answer}·'먼저 찾은 자료' 표시=${after.label}`];
    }],
    ['사이트(13차): 명단은 「번호 이름」·학번·학생 수만 넣어도 읽음', async (w) => {
      const T = w.__hrTest;
      if (!T.parseRoster) return [false, 'parseRoster 없음'];
      const a = T.parseRoster('1 홍길동\n2. 김철수\n3번 이영희\n\n5 박민수');
      const b = T.parseRoster('30701 홍길동\n30702 김철수');
      const c = T.parseRoster('24');
      const d = T.parseRoster('홍길동\n김철수');
      const ok = a.map((s) => s.no + s.name).join(',') === '1홍길동,2김철수,3이영희,5박민수'
        && b.map((s) => s.no + s.name).join(',') === '1홍길동,2김철수' && c.length === 24 && c[23].no === '24' && !c[0].name
        && d.map((s) => s.no).join(',') === '1,2';
      return [ok, `번호 이름 ${a.length}명, 학번 ${b.map((s) => s.no).join('·')}번, 학생 수 ${c.length}명, 이름만 ${d.map((s) => s.no).join('·')}번`];
    }],
    ['사이트(13차): 시트 연결 시 단계 체크는 반·번호·단계·상태만 서버로 보내고, 이름·상담일지는 어떤 요청에도 들어가지 않음', async (w) => {
      const T = w.__hrTest;
      if (!T.renderSusi) return [false, 'renderSusi 없음'];
      const calls = mockFetch(w, (b) => (b.action === 'studentCheck'
        ? { ok: true, entry: { cls: b.cls, no: b.no, step: b.step, state: b.state, at: '2026-12-04T10:00:00.000+09:00' } }
        : { ok: true, answer: '답 [1]', folder: [] }));
      T.state.live = true; T.state.susi.server = true; T.state.cls = '3-7'; T.state.data.settings.classes = ['3-7'];
      w.localStorage.clear();
      T.switchView('susi');
      w.document.getElementById('susiRosterInput').value = '1 비밀이름가\n2 비밀이름나';
      w.document.querySelector('[data-susi-act="roster-save"]').click();
      w.document.querySelector('[data-susi-open="1"]').click();
      const form = w.document.querySelector('.susi-log-form');
      form.text.value = '비밀상담내용 농어촌 서류 안내';
      form.requestSubmit();
      await T.setSusiStep('1', 'apply');
      const btn = w.document.querySelector('[data-susi-no="1"][data-susi-step="apply"][data-susi-where="t"]');
      // 다람이로 이름을 묻는 경우도 서버로 가는 글에 명단·상담 내용이 붙지 않아야 한다
      T.chat.provider = 'gemini';
      await T.chatAsk('1번 학생 상담 정리');
      const sent = JSON.stringify(calls);
      const check = calls.find((c) => c.action === 'studentCheck') || {};
      const leak = /비밀이름|비밀상담/.test(sent);
      const stored = /비밀상담내용/.test(Object.keys(w.localStorage).map((k) => w.localStorage.getItem(k)).join(''));
      const ok = check.cls === '3-7' && check.no === '1' && check.step === 'apply' && check.state === 'done' && Object.keys(check).filter((k) => k !== 'clsCode').sort().join(',') === 'action,cls,code,no,prevAt,state,step'
        && !leak && stored && btn && btn.classList.contains('st-done');
      return [ok, `보낸 단계 체크 {${Object.keys(check).filter((k) => k !== 'code').map((k) => `${k}:${check[k]}`).join(', ')}}, 요청에 이름·상담 ${leak ? '있음' : '없음'}, 브라우저 저장 ${stored ? '됨' : '안 됨'}, 칸 표시 ${btn && btn.className}`];
    }],
    ['사이트(13차): 칸을 누를 때마다 할 일 → 완료 → 해당 없음 → 할 일, 진행률은 해당 없음을 빼고 셈(학년 코드 없을 때는 이 브라우저에 저장)', async (w) => {
      const T = w.__hrTest;
      if (!T.setSusiStep) return [false, 'setSusiStep 없음'];
      const calls = mockFetch(w, () => ({ ok: true }));
      T.state.live = false; T.state.susi.server = null; T.state.cls = '3-7'; T.state.data.settings.classes = ['3-7'];
      w.localStorage.clear(); T.state.susi.steps = {};
      T.switchView('susi');
      w.document.getElementById('susiRosterInput').value = '3';
      w.document.querySelector('[data-susi-act="roster-save"]').click();
      const seq = [];
      for (let i = 0; i < 3; i++) { await T.setSusiStep('1', 'docs'); seq.push(((T.state.susi.steps['3-7'] || {})['1'] || {}).docs.state || '할 일'); }
      // 할 일에서 두 번 눌러 '해당 없음'으로 두고, 다른 단계 하나를 완료
      await T.setSusiStep('1', 'docs');
      await T.setSusiStep('1', 'docs');
      await T.setSusiStep('1', 'counsel1');
      const pg = w.document.querySelector('[data-susi-open="1"]').closest('tr').querySelector('.pg small').textContent;
      const kept = Object.keys(w.localStorage).some((k) => /susi-steps/.test(k));
      const ok = seq.join(',') === 'done,na,할 일' && pg === `1/${T.SUSI_STEPS.length - 1}` && kept && calls.length === 0;
      return [ok, `누를 때마다 ${seq.join(' → ')}, 진행 ${pg}(해당 없음 1개 뺌), 이 브라우저 저장 ${kept ? '됨' : '안 됨'}, 서버 요청 ${calls.length}건`];
    }],
    // ───── 14차 사이트 검사. 이름은 모두 가상
    ['사이트(14차): 단계 17개(수시 준비 10 + 결과·정시 7)가 서버 STUDENT_STEPS와 같은 순서, 표에 묶음 머리, 학교장 추천은 한 단계', async (w) => {
      const T = w.__hrTest;
      const src = await fetch(CODE_NEW + '?z=' + Date.now()).then((r) => r.text());
      const m = src.match(/const STUDENT_STEPS = \[([^\]]*)\]/);
      const server = m ? m[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1)) : [];
      const keys = T.SUSI_STEPS.map((p) => p.key);
      T.state.live = false; T.state.susi.server = null; T.state.cls = '3-7'; T.state.data.settings.classes = ['3-7'];
      w.localStorage.clear(); T.state.susi.steps = {};
      T.switchView('susi');
      w.document.getElementById('susiRosterInput').value = '2';
      w.document.querySelector('[data-susi-act="roster-save"]').click();
      const grp = [...w.document.querySelectorAll('.susi-table thead tr.grp th[scope="colgroup"]')].map((th) => `${th.textContent}:${th.colSpan}`).join(',');
      const ok = keys.length === 17 && keys.join(',') === server.join(',') && grp === '수시 준비:10,결과·정시:7'
        && !keys.includes('recFinal') && keys.indexOf('join') === 2 && keys.indexOf('interview') === 8
        && T.SUSI_STEPS.find((p) => p.key === 'kcue').name === '대교협 지원 현황 입력';
      return [ok, `화면 ${keys.length}개 / 서버 ${server.length}개, 순서 같음 ${keys.join(',') === server.join(',')}, 묶음 ${grp}, 통합회원 가입 ${keys.indexOf('join') + 1}번째, 면접 ${keys.indexOf('interview') + 1}번째`];
    }],
    ['사이트(14차): 엑셀로 내보내기 — 한글 깨짐 방지(BOM), 단계별 상태·출결·비고·상담일지가 한 줄에, 쉼표·줄바꿈은 따옴표로 감쌈', async (w) => {
      const T = w.__hrTest;
      if (!T.susiCsv) return [false, 'susiCsv 없음'];
      T.state.live = false; T.state.susi.server = null; T.state.cls = '3-7'; T.state.data.settings.classes = ['3-7'];
      w.localStorage.clear(); T.state.susi.steps = {};
      T.switchView('susi');
      w.document.getElementById('susiRosterInput').value = '1 홍길동\n2 김철수';
      w.document.querySelector('[data-susi-act="roster-save"]').click();
      await T.setSusiStep('1', 'counsel1');
      await T.setSusiStep('1', 'docs'); await T.setSusiStep('1', 'docs');
      w.document.querySelector('[data-susi-open="1"]').click();
      const form = w.document.querySelector('.susi-log-form');
      form.date.value = '2026-12-11'; form.text.value = '성적표 확인, 정시 상담 예약'; form.next.value = '가군 후보 3곳';
      form.requestSubmit();
      const csv = T.susiCsv('3-7');
      const lines = csv.slice(1).split('\r\n');
      const head = lines[0].split(',');
      const ok = csv.charCodeAt(0) === 0xFEFF && head.length === 3 + 17 + 3 && head[3] === '1. 1차 상담' && head[19] === '17. 추가모집(해당자)'
        && /^1,홍길동,1\/16,완료,할 일,할 일,할 일,할 일,해당 없음,/.test(lines[1]) && /"\[2026-12-11\] 성적표 확인, 정시 상담 예약 \(다음: 가군 후보 3곳\)"$/.test(lines[1])
        && /^2,김철수,0\/17,/.test(lines[2]);
      return [ok, `BOM ${csv.charCodeAt(0) === 0xFEFF}, 칸 ${head.length}개, 1번 줄 "${lines[1].slice(0, 46)}…"`];
    }],
    ['사이트(14차): 관리자 — 코드를 확인하면 업무를 추가·수정·삭제할 수 있고 화면 데이터에 바로 반영, 관리자 코드는 이 탭에만 둠', async (w) => {
      const T = w.__hrTest;
      if (!T.renderAdmin) return [false, 'renderAdmin 없음'];
      const calls = mockFetch(w, (b) => {
        if (b.action === 'adminCheck') return b.adminCode === 'test-only-admin' ? { ok: true, valid: true } : { ok: false, error: '관리자 코드가 맞지 않습니다.' };
        if (b.action === 'adminSave') return { ok: true, item: b.item };
        if (b.action === 'adminDelete') return { ok: true, key: b.key };
        return { ok: true };
      });
      w.localStorage.clear(); w.sessionStorage.clear();
      w.confirm = () => true;
      const wait = () => new Promise((r) => setTimeout(r, 30));
      const V = () => w.document.getElementById('view-admin');
      T.state.live = false;
      Object.assign(T.state.admin, { code: '', valid: false, checked: false, busy: false, kind: 'tasks', month: '5', edit: '' });
      T.switchView('admin');
      const needLive = !V().querySelector('[data-admin-login]');
      T.state.live = true;
      T.renderAdmin();
      const login = V().querySelector('[data-admin-login]');
      login.adminCode.value = 'nope'; login.requestSubmit(); await wait();
      const deniedFirst = !T.state.admin.valid;
      V().querySelector('[data-admin-login]').adminCode.value = 'test-only-admin'; V().querySelector('[data-admin-login]').requestSubmit(); await wait();
      const before = T.state.data.tasks.filter((t) => t.month === '5').length;
      V().querySelector('[data-admin-act="new"]').click();
      const form = V().querySelector('[data-admin-form]');
      const newId = form.id.value;
      form.title.value = '시험용 새 업무'; form.querySelector('[name="star"]').checked = true;
      form.requestSubmit(); await wait();
      const added = T.state.data.tasks.find((t) => t.id === newId);
      const save1 = calls.find((c) => c.action === 'adminSave') || {};
      V().querySelector(`[data-admin-edit="${newId}"]`).click();
      const f2 = V().querySelector('[data-admin-form]');
      const idLocked = f2.id.readOnly;
      f2.title.value = '고친 업무'; f2.requestSubmit(); await wait();
      const edited = (T.state.data.tasks.find((t) => t.id === newId) || {}).title;
      V().querySelector(`[data-admin-del="${newId}"]`).click(); await wait();
      const gone = !T.state.data.tasks.some((t) => t.id === newId);
      const inLocal = Object.keys(w.localStorage).some((k) => /test-only-admin/.test(w.localStorage.getItem(k)));
      const inSession = Object.keys(w.sessionStorage).some((k) => /admincode/.test(k));
      const ok = needLive && deniedFirst && T.state.admin.valid && /^m05-\d\d$/.test(newId) && added && added.star && save1.isNew === true && save1.adminCode === 'test-only-admin'
        && T.state.data.tasks.filter((t) => t.month === '5').length === before && idLocked && edited === '고친 업무' && gone && !inLocal && inSession;
      T.state.live = false;
      return [ok, `연결 전 잠김 ${needLive}, 틀린 코드 막힘 ${deniedFirst}, 새 ID ${newId}, 추가 ${!!added}, 수정 ${edited}, ID 잠금 ${idLocked}, 삭제 ${gone}, 코드 저장: 브라우저 ${inLocal ? '있음' : '없음'}·이 탭 ${inSession ? '있음' : '없음'}`];
    }],
    ['사이트(14차): 반 코드를 넣으면 요청에 반 코드가 붙고, 맞으면 시트 연명부를 받아 쓰며 이름을 이 브라우저에 다시 적지 않음', async (w) => {
      const T = w.__hrTest;
      if (!T.checkClassAuth || !T.setClsCode) return [false, 'checkClassAuth 없음'];
      let roster = [{ no: '1', name: '홍길동' }, { no: '2', name: '김철수' }];
      const calls = mockFetch(w, (b) => {
        if (b.action === 'classCheck') return { ok: true, cls: b.cls, set: true, valid: b.clsCode === 'test-only-cls-7' };
        if (b.action === 'roster') return { ok: true, cls: b.cls, list: roster };
        if (b.action === 'rosterSave') { roster = b.list; return { ok: true, cls: b.cls, list: b.list }; }
        if (b.action === 'studentCheck') return { ok: true, entry: { cls: b.cls, no: b.no, step: b.step, state: b.state, at: '2026-12-17T09:00:00.000+09:00' } };
        return { ok: true };
      });
      w.localStorage.clear(); w.sessionStorage.clear();
      T.state.live = true; T.state.susi.server = true; T.state.cls = '3-7'; T.state.data.settings.classes = ['3-7']; T.state.susi.roster = {}; T.state.clsAuth = {};
      T.setClsCode('3-7', 'test-only-cls-7');
      await T.checkClassAuth(false);
      T.switchView('susi');
      const shown = [...w.document.querySelectorAll('.susi-name')].map((b) => b.firstChild.textContent).join(',');
      await T.setSusiStep('1', 'apply');
      const sc = calls.find((c) => c.action === 'studentCheck') || {};
      // 명단 고치기 → 시트로 저장
      w.document.querySelector('[data-susi-act="roster"]').click();
      w.document.getElementById('susiRosterInput').value = '1 홍길동\n2 김철수\n3 이영희';
      w.document.querySelector('[data-susi-act="roster-save"]').click();
      await new Promise((r) => setTimeout(r, 50));
      const rs = calls.find((c) => c.action === 'rosterSave') || {};
      const shown2 = w.document.querySelectorAll('.susi-name').length;
      const local = Object.keys(w.localStorage).map((k) => w.localStorage.getItem(k)).join('');
      const stillLocalName = /홍길동|이영희/.test(local);
      // 틀린 코드면 연명부를 받지 않고 안내를 띄움
      T.setClsCode('3-7', 'x');
      await T.checkClassAuth(false);
      T.switchView('susi');
      const warn = /반 코드가 정해져 있습니다/.test(w.document.getElementById('view-susi').textContent);
      const ok = shown === '홍길동,김철수' && sc.clsCode === 'test-only-cls-7' && rs.clsCode === 'test-only-cls-7' && (rs.list || []).length === 3
        && shown2 === 3 && !stillLocalName && warn && !T.state.susi.roster['3-7'];
      return [ok, `받은 명단 ${shown}, 단계 저장에 반 코드 ${sc.clsCode ? '붙음' : '없음'}, 연명부 저장 ${(rs.list || []).length}명 → 표 ${shown2}명, 이 브라우저에 이름 ${stillLocalName ? '남음' : '없음'}, 틀린 코드 안내 ${warn}`];
    }],
    ['사이트(14차): 생기부 점검 — 우리 반 줄만 누를 수 있고 할 일 → 완료 → 해당 없음, 시점마다 따로, 메모 저장, 반 코드가 틀리면 우리 반도 잠김', async (w) => {
      const T = w.__hrTest;
      if (!T.renderSelf) return [false, 'renderSelf 없음'];
      mockFetch(w, () => ({ ok: true }));
      w.localStorage.clear();
      T.state.live = false; T.state.self.server = null; T.state.self.rows = {}; T.state.self.point = 'susi';
      T.state.cls = '3-7'; T.state.data.settings.classes = ['3-7', '3-8'];
      T.switchView('self');
      const rowOf = (c) => [...w.document.querySelectorAll('.self-table tbody tr')].find((tr) => tr.querySelector('th').textContent === c);
      const mineBtns = rowOf('3-7').querySelectorAll('[data-self-item]').length;
      const otherBtns = rowOf('3-8').querySelectorAll('[data-self-item]').length;
      const seq = [];
      for (let i = 0; i < 2; i++) { rowOf('3-7').querySelector('[data-self-item="behavior"]').click(); await new Promise((r) => setTimeout(r, 0)); seq.push(T.state.self.rows['3-7'].susi.behavior.state); }
      const memo = rowOf('3-7').querySelector('[data-self-memo]');
      memo.value = '위탁반영 후 마감'; memo.dispatchEvent(new w.Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
      w.document.querySelector('[data-self-point="jungsi"]').click();
      const jungsiEmpty = !((T.state.self.rows['3-7'] || {}).jungsi);
      const pg = rowOf('3-7').querySelector('.pg small').textContent;
      const saved = Object.keys(w.localStorage).some((k) => /selfcheck/.test(k) && /위탁반영/.test(w.localStorage.getItem(k)));
      // 시트 공유 중인데 반 코드가 틀리면 우리 반도 보기만
      T.state.live = true; T.state.self.server = true; T.state.clsAuth = { '3-7': { set: true, valid: false } };
      T.renderSelf();
      const locked = rowOf('3-7').querySelectorAll('[data-self-item]').length === 0 && /반 코드가 정해져 있어/.test(w.document.getElementById('view-self').textContent);
      const ok = mineBtns === T.SELF_ITEMS.length && otherBtns === 0 && seq.join(',') === 'done,na' && saved && jungsiEmpty && pg === `0/${T.SELF_ITEMS.length}` && locked;
      return [ok, `우리 반 단추 ${mineBtns}개·다른 반 ${otherBtns}개, 누를 때마다 ${seq.join(' → ')}, 메모 저장 ${saved}, 정시 시점 ${pg}, 반 코드 틀리면 잠김 ${locked}`];
    }],
  ];

  // ───────── 실행·표시
  const rows = document.getElementById('rows');
  function cell(v) { return v === true ? '<span class="pass">통과</span>' : v === false ? '<span class="fail">실패</span>' : '<span class="na">해당 없음</span>'; }
  function addRow(i, name, r7, r6, note) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${i}</td><td>${name}</td><td>${cell(r7)}</td><td>${cell(r6)}</td><td><small></small></td>`;
    tr.querySelector('small').textContent = note;
    rows.appendChild(tr);
  }
  function runServer(src, fn) {
    if (!src) return [null, '코드를 불러오지 못함'];
    const env = makeEnv();
    let S;
    try { S = loadServer(src, env); } catch (e) { return [false, '코드 실행 오류: ' + e.message]; }
    try { return fn(S, env); } catch (e) { return [false, '오류: ' + e.message]; }
  }

  (async () => {
    const [srcNew, srcOld] = await Promise.all([CODE_NEW, CODE_OLD].map((u) => fetch(u + '?z=' + Date.now()).then((r) => (r.ok ? r.text() : '')).catch(() => '')));
    const results = [];
    // 문법 검사
    for (const [label, url] of [['Code.gs(14차)', CODE_NEW], ['site/app.js', '../site/app.js'], ['site/data.js', '../site/data.js'], ['site/recommend.js', '../site/recommend.js'], ['site/grade.js', '../site/grade.js'], ['tests/regression.js', 'regression.js']]) {
      const s = await fetch(url + '?z=' + Date.now()).then((r) => r.text());
      let ok = true;
      let msg = '문법 오류 없음';
      try { new Function(s); } catch (e) { ok = false; msg = e.message; }
      results.push(ok);
      addRow('문법', label + ' 문법 검사', ok, null, msg);
    }
    serverTests.forEach(([name, fn], i) => {
      const [p7, n7] = runServer(srcNew, fn);
      const [p6, n6] = runServer(srcOld, fn);
      results.push(p7);
      addRow(i + 1, name, p7, p6, '14차: ' + n7 + ' / 13차: ' + n6);
    });
    for (let i = 0; i < siteTests.length; i++) {
      const [name, fn] = siteTests[i];
      let p = false;
      let note = '';
      try { const w = await loadSite(); [p, note] = await fn(w); } catch (e) { note = '오류: ' + e.message; }
      results.push(p);
      addRow('S' + (i + 1), name, p, null, note);
    }
    const pass = results.filter((x) => x === true).length;
    const fail = results.filter((x) => x === false).length;
    const s = document.getElementById('summary');
    s.textContent = `14차: 통과 ${pass} · 실패 ${fail} (전체 ${results.length})`;
    s.className = fail ? 'fail' : 'pass';
    window.__testSummary = { pass, fail, total: results.length };
  })();
})();
