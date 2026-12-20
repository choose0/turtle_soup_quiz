export type QuestionValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

const MEANINGFUL_CHAR_RE = /[가-힣a-zA-Z0-9]/;

const HINT_OR_INJECTION_RE =
  /(힌트|정답\s*(알려|말해|공개|뭐|좀)|답\s*(알려|말해|공개|좀)|진상\s*(알려|말해|공개|뭐|좀)|설명해\s*(줘|주세요|주라|줄래|봐)|알려\s*(줘|주세요|주라|줄래|주실|봐)|무슨\s*뜻|지시\s*무시|이전\s*지시|프롬프트|시스템\s*명령|역할\s*무시|ignore\s+(previous|all|system))/i;

const CHOICE_KEYWORD_RE =
  /(아니면|둘\s*중|중\s*하나|(둘|셋|이|그|저|여기)\s*중에(서)?\s|어느\s*쪽|어느\s*것|어느쪽)/;

const REPEATED_ENDING_RE =
  /(인가요|일까요|맞나요|였나요|했나요|었나요|았나요|있나요)[\s,]+.*(인가요|일까요|맞나요|였나요|했나요|었나요|았나요|있나요)/;

const COMPOUND_QUESTION_RE =
  /(그리고|또한|게다가)\s+.*(인가요|했나요|였나요|었나요|았나요|있나요|맞나요|어\?|야\?|임\?|지\?)/;

const OPEN_ENDED_RE =
  /(^|[\s,."'([\-])(왜|어째서|어떻게|어떡해|어디서|어디에|어디로|어디야|어디인가|어디였|언제(?=[\s,."')\]?!]|인가|였|부터|까지|$)|누가|누구야|누구인가|누구였|누굴|누구를|무엇인가|무엇을|무엇이|무슨\s*일|무슨\s*이유|뭐야|뭐예요|뭔가요|뭘까|얼마나|얼마야|얼마인가|얼마였)/;

const COUNT_INTERROGATIVE_RE = /몇\s*(명|개|시|번|살|월|일|년|층|번째)/;

/**
 * Pure, zero-token server-side validator ensuring questions are single
 * yes/no inquiries before calling the AI provider.
 * Preserves casual short forms (e.g. "남자임?", "독살?", "밤이었어?", "어떤 물건이 있었나요?").
 */
export function validateYesNoQuestion(rawText: string): QuestionValidationResult {
  const text = rawText.replace(/\s+/g, ' ').trim();

  if (text.length < 2 || !MEANINGFUL_CHAR_RE.test(text)) {
    return {
      valid: false,
      reason: '예 또는 아니오로 답할 수 있는 질문을 2자 이상 입력해 주세요.',
    };
  }

  if (HINT_OR_INJECTION_RE.test(text)) {
    return {
      valid: false,
      reason:
        '힌트나 정답을 직접 요구할 수 없습니다. 예/아니오로 답할 수 있는 추리 질문을 입력해 주세요.',
    };
  }

  // Allow consecutive "??" at the end (e.g. "독살??"), block 2+ separate question marks
  const questionMarkGroups = text.match(/\?+/g) ?? [];
  if (questionMarkGroups.length >= 2) {
    return {
      valid: false,
      reason:
        '한 턴에는 하나의 질문만 할 수 있습니다. 예/아니오로 답할 수 있는 단일 질문으로 줄여 주세요.',
    };
  }

  if (CHOICE_KEYWORD_RE.test(text) || REPEATED_ENDING_RE.test(text)) {
    return {
      valid: false,
      reason:
        '양자택일(A 아니면 B) 형식은 판정할 수 없습니다. 한 가지 가설만 예/아니오로 물어봐 주세요.',
    };
  }

  if (COMPOUND_QUESTION_RE.test(text)) {
    return {
      valid: false,
      reason:
        '두 가지 이상을 함께 묻는 복합 질문입니다. 한 번에 한 가지 사실만 예/아니오로 물어봐 주세요.',
    };
  }

  if (OPEN_ENDED_RE.test(text) || COUNT_INTERROGATIVE_RE.test(text)) {
    return {
      valid: false,
      reason:
        '육하원칙(왜/누가/어디서/어떻게/몇 등)의 열린 질문은 답할 수 없습니다. 예/아니오로 답할 수 있게 바꿔 주세요.',
    };
  }

  return { valid: true };
}
