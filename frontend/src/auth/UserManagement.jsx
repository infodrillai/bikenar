import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Group, Modal, MultiSelect, Skeleton, Stack, TextInput } from '@mantine/core';
import { request } from './api';

const countLabel = (count, label) => `${count} ${label}${count === 1 ? '' : 's'}`;

export default function UserManagement({ onBack, onLogout }) {
  const [data, setData] = useState(null);
  const [outlets, setOutlets] = useState(null);
  const [outletPickerOpen, setOutletPickerOpen] = useState(false);
  const [outletError, setOutletError] = useState('');
  const [editor, setEditor] = useState(null);
  const [secret, setSecret] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load(signal) {
    try {
      setData(await request('admin/users', { signal }));
    } catch (error) {
      if (signal?.aborted) return;
      if (error.status === 401 || error.status === 403) {
        onBack();
        return;
      }
      setError(error.message);
    }
  }

  async function loadOutlets(signal) {
    setOutletError('');
    try {
      setOutlets(await request('locations', { signal }));
    } catch (error) {
      if (!signal?.aborted) setOutletError(error.message);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    loadOutlets(controller.signal);
    return () => controller.abort();
  }, []);

  async function save(user, body, message) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request(user.id ? `admin/users/${user.id}` : 'admin/users', {
        method: user.id ? 'PATCH' : 'POST', body,
      });
      if (result.temporaryPassword) {
        setSecret({ username: user.username, password: result.temporaryPassword });
      }
      setEditor(null);
      setNotice(message);
      await load();
    } catch (error) {
      if (error.status === 401 || error.status === 403) onBack();
      else setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-admin">
      <Group justify="space-between">
        <Button variant="subtle" onClick={onBack}>Back to reports</Button>
        <Button variant="subtle" onClick={onLogout}>Sign out</Button>
      </Group>
      <Group justify="space-between" align="center" className="auth-admin-heading">
        <h1>User management</h1>
        <Button disabled={!data || busy} onClick={() => { setError(''); setEditor({ username: '', reportIds: [], outletIds: [] }); }}>Create user</Button>
      </Group>
      {error && <Alert color="red" role="alert">{error}{!data &&
        <Button ml="sm" variant="subtle" onClick={() => { setError(''); load(); }}>Retry</Button>}</Alert>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <Skeleton height={100} />}
      {data?.users.length === 0 && <p>Create a user to assign access to reports.</p>}
      {data?.users.length > 0 && <ul className="auth-user-list">
        {data.users.map(user => (
          <li key={user.id}>
            <div><strong>{user.username}</strong>
              <div className="auth-user-meta">{user.active ? 'Active' : 'Inactive'} · {countLabel(user.reportIds.length, 'report')} · {user.outletIds === null ? 'All outlets' : countLabel(user.outletIds.length, 'outlet')} · {user.mustChangePassword ? 'Password setup pending' : 'Password set'}</div>
            </div>
            <Group gap="xs">
              <Button variant="default" disabled={busy} onClick={() => { setError(''); setEditor(user); }}>Edit access</Button>
              <Button variant="default" disabled={busy} onClick={() => { setError(''); setEditor({ ...user, action: 'reset' }); }}>Reset password</Button>
              <Button variant="default" disabled={busy}
                onClick={() => { setError(''); setEditor({ ...user, action: 'status' }); }}>
                {user.active ? 'Deactivate' : 'Reactivate'}
              </Button>
            </Group>
          </li>
        ))}
      </ul>}
      <Modal opened={Boolean(editor)} onClose={() => { if (!busy) { setEditor(null); setError(''); } }}
        title={editor?.action === 'reset' ? 'Reset password' : editor?.action === 'status'
          ? (editor.active ? 'Deactivate user' : 'Reactivate user')
          : editor?.id ? `Edit access for ${editor.username}` : 'Create user'}>
        {editor && <form onSubmit={event => {
          event.preventDefault();
          if (editor.action === 'reset') save(editor, { resetPassword: true }, 'Password reset.');
          else if (editor.action === 'status') save(editor, { active: !editor.active }, editor.active ? 'User deactivated.' : 'User reactivated.');
          else save(editor, { ...(editor.id ? {} : { username: editor.username }), reportIds: editor.reportIds, outletIds: editor.outletIds },
            editor.id ? 'Access saved.' : 'User created.');
        }}>
          <Stack>
            {error && <Alert color="red" role="alert">{error}</Alert>}
            {editor.action ? <p>{editor.action === 'reset'
              ? `This signs out ${editor.username} and generates a new temporary password.`
              : editor.active ? `This signs out ${editor.username} and blocks sign-in.`
                : `${editor.username} can sign in with their current credentials.`}</p> : <>
              {!editor.id && <TextInput label="Username" description="Use 3–64 letters, digits, dots, underscores or hyphens."
                required pattern="[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,63}" value={editor.username}
                onChange={event => { const username = event.currentTarget.value; setEditor(prev => ({ ...prev, username })); }} />}
              <Checkbox.Group label="Report access" value={editor.reportIds}
                onChange={reportIds => setEditor(prev => ({ ...prev, reportIds }))}>
                <Stack gap="xs" mt="xs" className="auth-grants">
                  {data?.reports.map(report => <Checkbox key={report.id} value={report.id} label={report.title} />)}
                </Stack>
              </Checkbox.Group>
              <Checkbox label="Allow all outlets" checked={editor.outletIds === null}
                onChange={event => {
                  const all = event.currentTarget.checked;
                  setEditor(prev => ({ ...prev, outletIds: all ? null : [] }));
                }} />
              {editor.outletIds !== null && <MultiSelect label="Allowed outlets"
                description="These outlets apply to every report assigned above."
                searchable clearable disabled={!outlets}
                clearButtonProps={{ 'aria-label': 'Clear selected outlets' }}
                nothingFoundMessage="No matching outlets"
                dropdownOpened={outletPickerOpen}
                onDropdownOpen={() => setOutletPickerOpen(true)}
                onDropdownClose={() => setOutletPickerOpen(false)}
                onOptionSubmit={() => setOutletPickerOpen(false)}
                data={[
                  ...(outlets ?? []).map(outlet => ({ value: String(outlet.LocationID), label: outlet.LocationName })),
                  ...editor.outletIds.filter(id => !outlets?.some(outlet => Number(outlet.LocationID) === id))
                    .map(id => ({ value: String(id), label: `Outlet ${id} (inactive)` })),
                ]}
                value={editor.outletIds.map(String)}
                onChange={values => setEditor(prev => ({ ...prev, outletIds: values.map(Number) }))} />}
              {outletError && <Alert color="red" role="alert">{outletError}
                <Button ml="sm" variant="subtle" onClick={() => loadOutlets()}>Retry outlets</Button>
              </Alert>}
            </>}
            <Group justify="flex-end">
              <Button variant="default" disabled={busy} onClick={() => { setEditor(null); setError(''); }}>Cancel</Button>
              <Button type="submit" loading={busy}>{editor.action === 'reset' ? 'Reset password'
                : editor.action === 'status' ? (editor.active ? 'Deactivate' : 'Reactivate')
                  : editor.id ? 'Save access' : 'Create user'}</Button>
            </Group>
          </Stack>
        </form>}
      </Modal>
      <Modal opened={Boolean(secret)} onClose={() => setSecret(null)} title="Temporary password">
        {secret && <Stack>
          <p>Share this password directly with <strong>{secret.username}</strong>. It is shown once and must be changed at sign-in.</p>
          <TextInput label="Temporary password" value={secret.password} readOnly onFocus={event => event.currentTarget.select()} />
          <Button onClick={() => setSecret(null)}>Done</Button>
        </Stack>}
      </Modal>
    </main>
  );
}
