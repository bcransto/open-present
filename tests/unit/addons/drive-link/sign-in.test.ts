import { describe, expect, it } from 'vitest';
import { returnAddress, signInReturned, signInUrl } from '../../../../src/addons/drive-link/sign-in';

const ASKING = {
  clientId: 'client.apps.googleusercontent.com',
  scope: 'https://www.googleapis.com/auth/drive.file',
  redirectUri: 'https://bcransto.github.io/open-present/',
  nonce: 'n-1',
  driveId: 'file-1',
};

/** The `#` part Google sends the page back with, for what was sent in `url`. */
function answer(url: string, fields: Record<string, string>): string {
  const state = new URL(url).searchParams.get('state')!;
  return `#${new URLSearchParams({ state, ...fields })}`;
}

describe('signing in to Google', () => {
  it('is sent back to the app’s own address, without index.html', () => {
    expect(returnAddress('https://bcransto.github.io', '/open-present/')).toBe('https://bcransto.github.io/open-present/');
    expect(returnAddress('https://bcransto.github.io', '/open-present/index.html')).toBe('https://bcransto.github.io/open-present/');
  });

  it('asks Google which account only when told to', () => {
    expect(new URL(signInUrl(ASKING)).searchParams.get('prompt')).toBeNull();
    expect(new URL(signInUrl({ ...ASKING, chooseAccount: true })).searchParams.get('prompt')).toBe('select_account');
  });

  it('names the account Drive said chose the file, unless Google is to ask which', () => {
    expect(new URL(signInUrl(ASKING)).searchParams.get('login_hint')).toBeNull();
    expect(new URL(signInUrl({ ...ASKING, account: '1234' })).searchParams.get('login_hint')).toBe('1234');
    expect(new URL(signInUrl({ ...ASKING, account: '1234', chooseAccount: true })).searchParams.get('login_hint')).toBeNull();
  });

  it('asks for no more than the scope it is given', () => {
    expect(new URL(signInUrl(ASKING)).searchParams.get('include_granted_scopes')).toBeNull();
  });

  it('asks Google for a token for Drive, to be sent back to the app', () => {
    const url = new URL(signInUrl({ ...ASKING, domain: 'school.example' }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe(ASKING.clientId);
    expect(url.searchParams.get('redirect_uri')).toBe(ASKING.redirectUri);
    expect(url.searchParams.get('response_type')).toBe('token');
    expect(url.searchParams.get('scope')).toBe(ASKING.scope);
    expect(url.searchParams.get('hd')).toBe('school.example');
  });

  it('has the token back, and the file that was asked for', () => {
    const hash = answer(signInUrl(ASKING), { access_token: 'ya29.token', token_type: 'Bearer', expires_in: '3599' });
    expect(signInReturned(hash, 'n-1')).toEqual({ kind: 'signed-in', token: 'ya29.token', seconds: 3599, driveId: 'file-1' });
  });

  it('takes a token whose life is not given to last an hour', () => {
    const hash = answer(signInUrl(ASKING), { access_token: 't' });
    expect(signInReturned(hash, 'n-1')).toMatchObject({ kind: 'signed-in', seconds: 3600 });
  });

  it('says when Google or the person said no', () => {
    const hash = answer(signInUrl(ASKING), { error: 'access_denied' });
    expect(signInReturned(hash, 'n-1')).toEqual({ kind: 'refused', error: 'access_denied', driveId: 'file-1' });
  });

  it('will not use an answer this tab did not ask for', () => {
    const hash = answer(signInUrl(ASKING), { access_token: 't' });
    expect(signInReturned(hash, 'another')).toEqual({ kind: 'not-asked' });
    expect(signInReturned(hash, null)).toEqual({ kind: 'not-asked' });
    expect(signInReturned('#state=%7Bnot%20json&access_token=t', 'n-1')).toEqual({ kind: 'not-asked' });
    expect(signInReturned(`#${new URLSearchParams({ state: '{"nonce":"n-1"}', access_token: 't' })}`, 'n-1')).toEqual({ kind: 'not-asked' });
  });

  it('is nothing when the page was not sent back from Google', () => {
    expect(signInReturned('', 'n-1')).toEqual({ kind: 'none' });
    expect(signInReturned('#page-2', 'n-1')).toEqual({ kind: 'none' });
    expect(signInReturned('#state=x', 'n-1')).toEqual({ kind: 'none' });
  });
});
