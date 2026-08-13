const notice = document.querySelector('#notice');
const formSection = document.querySelector('#record-form-section');
const form = document.querySelector('#record-form');
const recordId = document.querySelector('#record-id');
const recordsElement = document.querySelector('#records');
const emptyState = document.querySelector('#empty-state');
let records = [];

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}
function showNotice(message, kind = 'error') {
  notice.textContent = message;
  notice.className = `notice ${kind}`;
  window.setTimeout(() => { notice.className = 'notice hidden'; }, 4500);
}
async function requireStudent() {
  const response = await fetch('/api/user');
  if (!response.ok) return window.location.replace('/');
  const user = await response.json();
  if (user.type !== 'student') return window.location.replace('teacher-dashboard');
  document.querySelector('#user-name').textContent = user.name;
}
function showForm(record = null) {
  form.reset();
  recordId.value = record?.id || '';
  document.querySelector('#record-form-title').textContent = record ? 'Edit sports record' : 'Add sports record';
  form.querySelector('button[type="submit"]').textContent = record ? 'Update record' : 'Save record';
  if (record) {
    form.elements.sport_name.value = record.sport_name;
    form.elements.years_experience.value = record.years_experience;
    form.elements.achievements.value = record.achievements || '';
  }
  formSection.classList.remove('hidden');
  formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function hideForm() {
  form.reset();
  recordId.value = '';
  formSection.classList.add('hidden');
}
function fileLink(filename, label) {
  return filename ? `<a href="/uploads/${encodeURIComponent(filename)}" target="_blank" rel="noopener">${label}</a>` : '';
}
function renderRecords() {
  const search = document.querySelector('#search').value.trim().toLowerCase();
  const visible = records.filter((record) => `${record.sport_name} ${record.achievements || ''}`.toLowerCase().includes(search));
  emptyState.classList.toggle('hidden', visible.length !== 0);
  recordsElement.innerHTML = visible.map((record) => `
    <article class="record-card">
      <div class="section-heading"><h3>${escapeHtml(record.sport_name)}</h3><span class="badge">${record.years_experience} year${record.years_experience === 1 ? '' : 's'}</span></div>
      <p>${escapeHtml(record.achievements || 'No achievements entered.')}</p>
      <div class="file-list">${fileLink(record.certificate_path, 'Certificate')}${fileLink(record.photo_path, 'Photo')}</div>
      <div class="card-actions"><button class="secondary" data-action="edit" data-id="${record.id}">Edit</button><button class="danger" data-action="delete" data-id="${record.id}">Delete</button></div>
    </article>`).join('');
}
async function loadRecords() {
  try {
    const response = await fetch('/api/student/records');
    if (!response.ok) throw new Error('Could not load your records.');
    records = await response.json();
    renderRecords();
  } catch (error) { showNotice(error.message); }
}

document.querySelector('#show-add').addEventListener('click', () => showForm());
document.querySelector('#cancel-edit').addEventListener('click', hideForm);
document.querySelector('#search').addEventListener('input', renderRecords);
recordsElement.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  const record = records.find((item) => item.id === Number(button.dataset.id));
  if (!record) return;
  if (button.dataset.action === 'edit') return showForm(record);
  if (!confirm(`Delete the ${record.sport_name} record?`)) return;
  try {
    const response = await fetch(`/api/student/records/${record.id}`, { method: 'DELETE' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not delete the record.');
    showNotice(data.message, 'success');
    await loadRecords();
  } catch (error) { showNotice(error.message); }
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const editing = Boolean(recordId.value);
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const response = await fetch(editing ? `/api/student/records/${recordId.value}` : '/api/student/records', {
      method: editing ? 'PUT' : 'POST', body: new FormData(form)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save the record.');
    hideForm();
    showNotice(data.message, 'success');
    await loadRecords();
  } catch (error) { showNotice(error.message); } finally { button.disabled = false; }
});
document.querySelector('#logout').addEventListener('click', async () => { await fetch('/api/logout', { method: 'POST' }); window.location.assign('/'); });

(async () => { await requireStudent(); await loadRecords(); })();
