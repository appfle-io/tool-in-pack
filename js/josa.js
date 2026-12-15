/**
 * TIP · 한국어 조사 (josa) — 진단 P1-8
 *
 * 화면에 `icon-512.png을(를) 열었습니다` 처럼 두 가지를 함께 적어 두던 30곳을
 * 받침 하나로 고른다. 규칙은 세 갈래다.
 *   1) 한글 음절  — (코드 - 0xAC00) % 28 === 0 이면 받침 없음
 *   2) 숫자       — 읽는 소리로 본다 (0 영·1 일·2 이·3 삼·4 사·5 오·6 육·7 칠·8 팔·9 구)
 *   3) 그 밖(라틴·기호) — 받침 없이 읽히는 것으로 보고 를/가/는 을 고른다
 *      (`icon-512.png` → '피엔지' → 를). 애매하면 부르는 쪽에서 말을 다시 짓는다.
 *
 *   josa('icon-512.png', 'eul')  → '를'
 *   `icon-512.png${josa('icon-512.png', 'eul')} 열었습니다`
 */

const PAIRS = {
  eul: ['을', '를'],   // 목적격
  i: ['이', '가'],     // 주격
  eun: ['은', '는'],   // 주제
  gwa: ['과', '와'],   // 접속
  euro: ['으로', '로'], // 방향 (받침 없음 + ㄹ 받침은 '로')
};

// 숫자를 읽었을 때 받침이 있는지 (0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔)
const DIGIT_BATCHIM = [true, true, false, true, false, false, true, true, true, false];

/** 마지막 글자에 받침이 있는지. 한글 음절 → 코드 계산, 숫자 → 읽는 소리, 그 밖 → 없음. */
export function hasBatchim(word) {
  const text = String(word ?? '').trim().replace(/["'”’)\]}»….,:;!?]+$/, '');
  if (!text) return false;
  const ch = text[text.length - 1];
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (ch >= '0' && ch <= '9') return DIGIT_BATCHIM[Number(ch)];
  return false;
}

/** kind: 'eul' | 'i' | 'eun' | 'gwa' | 'euro' */
export function josa(word, kind = 'eul') {
  const pair = PAIRS[kind] || PAIRS.eul;
  const text = String(word ?? '');
  const batchim = hasBatchim(text);
  if (kind === 'euro') {
    // 'ㄹ' 받침은 '로' (서울로) — 그 밖의 받침은 '으로'
    const ch = text.trim().slice(-1);
    const code = ch.charCodeAt(0);
    const jong = code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 : 0;
    return jong === 0 || jong === 8 ? pair[1] : pair[0];
  }
  return batchim ? pair[0] : pair[1];
}

/** 앞 낱말과 조사를 붙여 쓴다 — `${name} 을(를)` 의 빈칸 없이. */
export function withJosa(word, kind = 'eul') {
  return `${String(word ?? '')}${josa(word, kind)}`;
}
