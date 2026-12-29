import { NATIVE_HOST, RunnerHostMessage, RunnerHostReply } from './types';

/**
 * 내 컴퓨터의 PINProof 러너에 메시지 하나를 보낸다(Chrome Native Messaging). Chrome 이 러너를 켜서 답을 받는다.
 * 러너를 설치하지 않았거나 부를 수 없으면 null.
 */
export function callRunnerHost(
  message: RunnerHostMessage,
): Promise<RunnerHostReply | null> {
  return new Promise((resolve) => {
    if (!chrome.runtime.sendNativeMessage) {
      resolve(null);
      return;
    }
    try {
      chrome.runtime.sendNativeMessage(
        NATIVE_HOST,
        message,
        (reply?: RunnerHostReply) => {
          resolve(chrome.runtime.lastError || !reply ? null : reply);
        },
      );
    } catch {
      resolve(null);
    }
  });
}
