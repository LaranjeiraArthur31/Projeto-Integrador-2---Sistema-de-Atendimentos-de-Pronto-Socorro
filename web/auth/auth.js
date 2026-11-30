// Login e cadastro de profissionais (as duas páginas usam este arquivo).
// Não carrega comum.js: lá a sessão é exigida e um 401 mandaria de volta ao login,
// por isso o fetch para /auth/login e /auth/cadastro fica aqui mesmo.
const formulario = document.querySelector('form');
const mensagem = document.getElementById('mensagem');
const ehCadastro = formulario.id === 'cadastro-form';

// Cadastro: o registro no conselho (CRM/COREN) é obrigatório só para Médico e Enfermeiro.
const cargo = document.getElementById('cargo');
const registro = document.getElementById('registro_conselho');
function atualizarRegistro() {
  if (ehCadastro) registro.required = ['Medico', 'Enfermeiro'].includes(cargo.value);
}
if (ehCadastro) {
  cargo.addEventListener('change', atualizarRegistro);
  atualizarRegistro();
}

formulario.addEventListener('submit', async (evento) => {
  // Impede o envio padrão do navegador (recarregar a página); quem envia é o fetch abaixo.
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(formulario));
  mensagem.className = 'auth-message';
  if (ehCadastro && dados.senha !== dados.confirmacao) {
    mensagem.textContent = 'As senhas não coincidem.';
    return;
  }
  delete dados.confirmacao;
  const botao = formulario.querySelector('button[type="submit"]');
  botao.disabled = true;
  mensagem.textContent = ehCadastro ? 'Cadastrando...' : 'Entrando...';
  try {
    const resposta = await fetch(ehCadastro ? '/auth/cadastro' : '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados)
    });
    const corpo = await resposta.json();
    if (!resposta.ok) throw new Error(corpo.erro || 'Não foi possível concluir a operação.');
    if (ehCadastro) {
      formulario.reset();
      atualizarRegistro();
      mensagem.className = 'auth-message success';
      mensagem.textContent = 'Cadastro concluído. Use o link "Entrar" abaixo para acessar o sistema.';
    } else {
      window.location.replace(corpo.destino);
    }
  } catch (erro) {
    mensagem.textContent = erro.message;
  } finally {
    botao.disabled = false;
  }
});
