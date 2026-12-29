import {
  Button,
  Callout,
  Field,
  ModalDialog,
  TextField,
  useToast,
} from '@haekii-studio/ui-react';
import {
  BRAND,
  DEFAULT_HOST,
  TOKEN_COMMAND,
  isInsecureHost,
  normalizeHost,
} from '@pinproof/shared';
import { useState } from 'react';
import type {
  ServerConnection,
  ServerErrorCode,
} from '@/entities/handoff/api/pinproof-server';
import { SERVED_HOST } from '@/shared/config/served-host';
import { CopyIcon, XIcon } from '@/shared/ui/kit/icon';
import { useModal } from '@/shared/ui/kit/use-modal';

export function serverErrorText(code: ServerErrorCode): string {
  return {
    unreachable:
      '서버에 닿지 않습니다. 서버가 켜져 있는지, 주소가 맞는지 확인해 주세요.',
    origin: `서버가 이 화면의 접속을 허용하지 않습니다. 서버를 최신으로 바꾸고, 그래도 막히면 서버의 PINPROOF_WEB_ORIGINS 에 ${window.location.origin} 을 넣어 주세요.`,
    unauthorized: '토큰이 맞지 않습니다.',
    rate_limited:
      '요청이 많아 서버가 잠시 막았습니다. 1분 뒤에 다시 읽어 주세요.',
    not_pinproof: `이 주소는 ${BRAND} 서버가 아닙니다.`,
    server: '서버에 오류가 났습니다. 서버 로그를 확인해 주세요.',
  }[code];
}

export interface ServerDialogProps {
  open: boolean;
  /** 연결한 주소. 없으면 null */
  host: string | null;
  onConnect: (connection: ServerConnection) => Promise<ServerErrorCode | null>;
  onDisconnect: () => void;
  onClose: () => void;
}

export function ServerDialog({
  open,
  host,
  onConnect,
  onDisconnect,
  onClose,
}: ServerDialogProps) {
  const ref = useModal(open);
  const toast = useToast();
  const [address, setAddress] = useState(SERVED_HOST ?? host ?? DEFAULT_HOST);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [addressError, setAddressError] = useState<string>();
  const [error, setError] = useState<ServerErrorCode | null>(null);
  const typed = normalizeHost(address);

  const close = () => {
    setToken('');
    setError(null);
    setAddressError(undefined);
    onClose();
  };

  const submit = async () => {
    if (busy) return;
    if (!typed)
      return setAddressError(
        'http:// 또는 https:// 로 시작하는 주소를 넣어 주세요.',
      );
    setBusy(true);
    setError(null);
    const failed = await onConnect({ host: typed, token: token.trim() });
    setBusy(false);
    if (failed) return setError(failed);
    toast.show({ title: '서버를 연결했습니다.' });
    close();
  };

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(TOKEN_COMMAND);
      toast.show({ title: '토큰을 보는 터미널 명령어를 복사했습니다.' });
    } catch {
      toast.show({ title: '명령어를 복사하지 못했습니다.', color: 'danger' });
    }
  };

  return (
    <ModalDialog
      ref={ref}
      id='archive-server'
      size='s'
      label={`${BRAND} 서버`}
      onClose={close}
    >
      <form
        noValidate
        className='flex min-w-0 flex-col gap-4 break-words'
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className='flex items-center justify-between gap-2'>
          <h2 className='text-base font-semibold'>{BRAND} 서버</h2>
          <Button
            size='s'
            variant='plain'
            aria-label='닫기'
            start={<XIcon size={15} />}
            onClick={close}
          />
        </div>
        {/* 서버가 준 화면은 그 서버만 부를 수 있어 주소를 묻지 않는다 */}
        {!SERVED_HOST && (
          <Field label='서버 주소' error={addressError}>
            <TextField
              value={address}
              placeholder={DEFAULT_HOST}
              spellCheck={false}
              onChange={(e) => {
                setAddress(e.target.value);
                setAddressError(undefined);
              }}
            />
          </Field>
        )}
        <Field label='토큰'>
          <TextField
            type='password'
            autoComplete='off'
            value={token}
            onChange={(e) => setToken(e.target.value)}
            end={
              <Button
                size='xs'
                variant='plain'
                aria-label='토큰을 보는 명령어 복사'
                title='토큰을 보는 터미널 명령어 복사'
                start={<CopyIcon size={13} />}
                onClick={copyCommand}
              />
            }
          />
        </Field>
        {typed && isInsecureHost(typed) && (
          <Callout color='warning' size='s'>
            http 주소라 토큰과 원문이 암호화되지 않습니다.
          </Callout>
        )}
        {error && (
          <Callout color='danger' size='s' role='alert'>
            {serverErrorText(error)}
          </Callout>
        )}
        <div className='flex justify-end gap-1.5'>
          {host && (
            <Button
              variant='plain'
              className='mr-auto'
              onClick={() => {
                onDisconnect();
                toast.show({ title: '서버 연결을 해제했습니다.' });
                close();
              }}
            >
              연결 해제
            </Button>
          )}
          <Button type='submit' loading={busy} disabled={!token.trim()}>
            {host ? '다시 연결' : '연결'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
