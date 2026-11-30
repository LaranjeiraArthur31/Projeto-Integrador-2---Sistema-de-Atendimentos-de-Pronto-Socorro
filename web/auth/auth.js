// Login e cadastro de profissionais (as duas páginas usam este arquivo).
// Não carrega comum.js: lá a sessão é exigida e um 401 mandaria de volta ao login,
// por isso o fetch para /auth/login e /auth/cadastro fica aqui mesmo.
const form = document.querySelector('form');
const message = document.getElementById('mensagem');
const registering = form.id === 'cadastro-form';

// Cadastro: o registro no conselho (CRM/COREN) é obrigatório só para Médico e Enfermeiro.
const cargo = document.getElementById('cargo');
const registro = document.getElementById('registro_conselho');
function atualizarRegistro() {
  if (registering) registro.required = ['Medico', 'Enfermeiro'].includes(cargo.value);
}
if (registering) {
  cargo.addEventListener('change', atualizarRegistro);
  atualizarRegistro();
}

form.addEventListener('submit', async (event) => {
  // Impede o envio padrão do navegador (recarregar a página); quem envia é o fetch abaixo.
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  message.className = 'auth-message';
  if (registering && data.senha !== data.confirmacao) {
    message.textContent = 'As senhas não coincidem.';
    return;
  }
  delete data.confirmacao;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  message.textContent = registering ? 'Cadastrando...' : 'Entrando...';
  try {
    const response = await fetch(registering ? '/auth/cadastro' : '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.erro || 'Não foi possível concluir a operação.');
    if (registering) {
      form.reset();
      atualizarRegistro();
      message.className = 'auth-message success';
      message.textContent = 'Cadastro concluído. Use o link "Entrar" abaixo para acessar o sistema.';
    } else {
      window.location.replace(payload.destino);
    }
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
