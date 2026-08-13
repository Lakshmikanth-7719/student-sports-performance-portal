const notice = document.querySelector('#notice');
const loginSection = document.querySelector('#login-section');
const registerSection = document.querySelector('#register-section');
const identifierLabel = document.querySelector('#identifier-label');
const identifier = document.querySelector('#identifier');

function showNotice(message, kind = 'error') {
  notice.textContent = message;
  notice.className = `notice ${kind}`;
}
function clearNotice() {
  notice.className = 'notice hidden';
  notice.textContent = '';
}
function setMode(mode) {
  clearNotice();
  loginSection.classList.toggle('hidden', mode === 'register');
  registerSection.classList.toggle('hidden', mode !== 'register');
}
function selectedRole() {
  return document.querySelector('input[name="role"]:checked').value;
}
function updateRoleFields() {
  const student = selectedRole() === 'student';
  identifierLabel.textContent = student ? 'USN' : 'Username';
  identifier.placeholder = student ? 'e.g. 1RR22CS001' : 'e.g. admin';
  document.querySelector('#register-link').classList.toggle('hidden', !student);
}

document.querySelectorAll('input[name="role"]').forEach((input) => input.addEventListener('change', updateRoleFields));
document.querySelector('#show-register').addEventListener('click', () => setMode('register'));
document.querySelector('#show-login').addEventListener('click', () => setMode('login'));

document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearNotice();
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userType: selectedRole(),
        identifier: identifier.value.trim(),
        password: document.querySelector('#password').value
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not log in.');
    window.location.assign(data.redirectUrl);
  } catch (error) {
    showNotice(error.message);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearNotice();
  const form = event.currentTarget;
  const password = form.elements.password.value;
  if (password !== document.querySelector('#confirm-password').value) {
    showNotice('The two passwords do not match.');
    return;
  }
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        usn: form.elements.usn.value.trim(),
        name: form.elements.name.value.trim(),
        password
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not register.');
    form.reset();
    setMode('login');
    showNotice(data.message, 'success');
  } catch (error) {
    showNotice(error.message);
  } finally {
    button.disabled = false;
  }
});

(async () => {
  try {
    const response = await fetch('/api/user');
    if (!response.ok) return;
    const user = await response.json();
    window.location.replace(user.type === 'student' ? 'student-dashboard' : 'teacher-dashboard');
  } catch (_) { /* The normal state is not logged in. */ }
})();

updateRoleFields();
