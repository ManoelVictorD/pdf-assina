/* pdf-assina — painel de demonstração.
   Vanilla JS, sem dependência externa, sem log no console (regra A39:
   o console do navegador tem que ficar totalmente silencioso). */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- abas ---------- */
  var abas = document.querySelectorAll('.aba');
  abas.forEach(function (aba) {
    aba.addEventListener('click', function () {
      abas.forEach(function (a) {
        a.classList.remove('ativa');
        a.setAttribute('aria-selected', 'false');
      });
      aba.classList.add('ativa');
      aba.setAttribute('aria-selected', 'true');
      var titulos = {
        assinar: 'Assinar PDF: pdf-assina',
        verificar: 'Verificar assinatura: pdf-assina',
        demo: 'Demonstracao: pdf-assina'
      };
      document.title = titulos[aba.dataset.aba] || document.title;
      document.querySelectorAll('.painel-aba').forEach(function (p) {
        p.classList.add('ativo');
        p.hidden = p.id !== 'painel-' + aba.dataset.aba;
        p.classList.toggle('ativo', p.id === 'painel-' + aba.dataset.aba);
      });
    });
  });

  /* ---------- zonas de arquivo (clique + arrastar) ---------- */
  function ligarZona(zonaId, inputId, arquivoId, aceitar) {
    var zona = $(zonaId);
    var input = $(inputId);
    var saida = $(arquivoId);
    zona.addEventListener('click', function () { input.click(); });
    zona.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      zona.addEventListener(ev, function (e) { e.preventDefault(); zona.classList.add('arrastando'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      zona.addEventListener(ev, function (e) { e.preventDefault(); zona.classList.remove('arrastando'); });
    });
    zona.addEventListener('drop', function (e) {
      var f = e.dataTransfer.files[0];
      if (f) { input.files = e.dataTransfer.files; mostrarArquivo(f); }
    });
    input.addEventListener('change', function () {
      if (input.files[0]) mostrarArquivo(input.files[0]);
    });
    function mostrarArquivo(f) {
      if (aceitar && !aceitar(f)) {
        saida.hidden = false;
        saida.textContent = 'Arquivo inválido: ' + f.name + ', confira o tipo esperado.';
        input.value = '';
        return;
      }
      saida.hidden = false;
      saida.textContent = f.name + ' (' + Math.round(f.size / 1024) + ' KB)';
    }
  }
  var ehPdf = function (f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name); };
  var ehP12 = function (f) { return /\.(p12|pfx)$/i.test(f.name); };
  ligarZona('zona-pdf', 'input-pdf', 'arquivo-pdf', ehPdf);
  ligarZona('zona-p12', 'input-p12', 'arquivo-p12', ehP12);
  ligarZona('zona-verificar', 'input-verificar', 'arquivo-verificar', ehPdf);

  /* ---------- helpers (DOM/textContent — elevação onda 2: sem HTML
     interpretado nem escape manual; dado externo nunca vira marcação) ---------- */
  function no(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function mostrarResultadoNos(el, ok, nos) {
    el.hidden = false;
    el.className = 'resultado ' + (ok ? 'ok' : 'erro');
    el.replaceChildren(...nos);
  }
  function mostrarResultado(el, ok, titulo, texto) {
    var nos = [no('h3', null, titulo)];
    if (texto) nos.push(no('p', null, texto));
    mostrarResultadoNos(el, ok, nos);
  }
  function erroApi(data) {
    if (data && data.error && data.error.message) return data.error.message;
    return 'Não foi possível completar a operação. Tente de novo.';
  }
  function baixarBlob(blob, nome) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  /* ---------- assinar ---------- */
  $('form-assinar').addEventListener('submit', function (e) {
    e.preventDefault();
    var pdf = $('input-pdf').files[0];
    var p12 = $('input-p12').files[0];
    var nome = $('campo-nome').value.trim();
    var resultado = $('resultado-assinar');
    if (!pdf) { mostrarResultado(resultado, false, 'Falta o PDF', 'Escolha o PDF para assinar.'); return; }
    if (!p12) { mostrarResultado(resultado, false, 'Falta o certificado', 'Escolha o arquivo .p12/.pfx do seu certificado digital.'); return; }
    if (!nome) { mostrarResultado(resultado, false, 'Falta o nome', 'Informe o nome do signatário.'); return; }
    var botao = $('botao-assinar');
    botao.disabled = true;
    botao.textContent = 'Assinando…';
    var form = new FormData();
    form.append('pdf', pdf);
    form.append('p12', p12);
    form.append('name', nome);
    form.append('reason', $('campo-motivo').value);
    form.append('location', $('campo-local').value);
    form.append('contactInfo', $('campo-contato').value);
    form.append('passphrase', $('campo-senha').value);
    fetch('/api/v1/sign', { method: 'POST', body: form })
      .then(function (resp) {
        if (!resp.ok) {
          return resp.json().then(function (d) { throw new Error(erroApi(d)); });
        }
        var nomeSaida = pdf.name.replace(/\.pdf$/i, '') + '-assinado.pdf';
        return resp.blob().then(function (blob) { return { blob: blob, nome: nomeSaida }; });
      })
      .then(function (r) {
        baixarBlob(r.blob, r.nome);
        mostrarResultado(resultado, true, 'PDF assinado', 'O download do PDF assinado começou. Verifique a assinatura na aba “Verificar assinatura”.');
        carregarAuditoria();
      })
      .catch(function (err) {
        mostrarResultado(resultado, false, 'Não foi possível assinar', err.message);
      })
      .finally(function () {
        botao.disabled = false;
        botao.textContent = 'Assinar PDF';
      });
  });

  /* ---------- verificar ---------- */
  $('botao-verificar').addEventListener('click', function () {
    var pdf = $('input-verificar').files[0];
    var resultado = $('resultado-verificar');
    if (!pdf) { mostrarResultado(resultado, false, 'Falta o PDF', 'Escolha o PDF assinado para verificar.'); return; }
    var botao = $('botao-verificar');
    botao.disabled = true;
    botao.textContent = 'Verificando…';
    var form = new FormData();
    form.append('pdf', pdf);
    fetch('/api/v1/verify', { method: 'POST', body: form })
      .then(function (resp) {
        return resp.json().then(function (d) {
          if (!resp.ok) throw new Error(erroApi(d));
          return d;
        });
      })
      .then(function (rel) {
        var nos = [no('h3', null, rel.valid ? 'Assinatura válida' : 'Assinatura inválida ou ausente'),
          no('p', null, rel.valid
            ? 'O resumo criptográfico e a assinatura conferem com o certificado. O documento não foi alterado depois da assinatura.'
            : 'Alguma checagem falhou, veja abaixo o que não conferiu.')];
        var lista = no('ul', 'check-lista');
        rel.checks.forEach(function (c) {
          var li = no('li', c.passed ? 'passou' : 'falhou');
          li.append(no('strong', null, c.name + ':'), document.createTextNode(' ' + c.detail));
          lista.append(li);
        });
        nos.push(lista);
        if (rel.certificate) {
          var cert = no('p', 'cert-info');
          cert.append(no('strong', null, 'Certificado:'), document.createTextNode(' ' + rel.certificate.subject),
            document.createElement('br'),
            no('strong', null, 'Emissor:'), document.createTextNode(' ' + rel.certificate.issuer),
            document.createElement('br'),
            no('strong', null, 'Validade:'),
            document.createTextNode(' ' + rel.certificate.validFrom.slice(0, 10) + ' a ' +
              rel.certificate.validTo.slice(0, 10) + (rel.certificate.selfSigned ? ' (autoassinado)' : '')));
          nos.push(cert);
        }
        if (rel.signingTime) {
          var dt = no('p'); dt.append(no('strong', null, 'Data da assinatura:'),
            document.createTextNode(' ' + rel.signingTime)); nos.push(dt);
        }
        if (rel.digestAlgorithm) {
          var dg = no('p'); dg.append(no('strong', null, 'Resumo:'),
            document.createTextNode(' ' + rel.digestAlgorithm)); nos.push(dg);
        }
        if (rel.warnings && rel.warnings.length) {
          var avisos = no('div', 'avisos');
          avisos.append(no('strong', null, 'Avisos:'));
          var ul = no('ul');
          rel.warnings.forEach(function (w) { ul.append(no('li', null, w)); });
          avisos.append(ul); nos.push(avisos);
        }
        mostrarResultadoNos(resultado, rel.valid, nos);
        carregarAuditoria();
      })
      .catch(function (err) {
        mostrarResultado(resultado, false, 'Não foi possível verificar', err.message);
      })
      .finally(function () {
        botao.disabled = false;
        botao.textContent = 'Verificar assinatura';
      });
  });

  /* ---------- demonstração ---------- */
  $('botao-demo-assinar').addEventListener('click', function () {
    var botao = $('botao-demo-assinar');
    var saida = $('saida-demo-assinar');
    var resultado = $('resultado-demo');
    botao.disabled = true;
    botao.textContent = 'Assinando…';
    fetch('/api/v1/sign/demo', { method: 'POST' })
      .then(function (resp) {
        if (!resp.ok) return resp.json().then(function (d) { throw new Error(erroApi(d)); });
        return resp.blob();
      })
      .then(function (blob) {
        baixarBlob(blob, 'pdf-assina-exemplo-assinado.pdf');
        saida.hidden = false;
        saida.textContent = 'PDF de exemplo assinado baixado. Verifique-o na aba “Verificar assinatura”.';
        mostrarResultado(resultado, true, 'Demonstração concluída', 'O PDF de exemplo foi assinado com o certificado de demonstração (autoassinado). Baixe e verifique na aba “Verificar assinatura”.');
        carregarAuditoria();
      })
      .catch(function (err) {
        mostrarResultado(resultado, false, 'Não foi possível demonstrar', err.message);
      })
      .finally(function () {
        botao.disabled = false;
        botao.textContent = 'Assinar PDF de exemplo';
      });
  });

  $('botao-demo-cert').addEventListener('click', function () {
    var botao = $('botao-demo-cert');
    var saida = $('saida-demo-cert');
    botao.disabled = true;
    botao.textContent = 'Gerando…';
    fetch('/api/v1/certificates/demo', { method: 'POST' })
      .then(function (resp) {
        return resp.json().then(function (d) {
          if (!resp.ok) throw new Error(erroApi(d));
          return d;
        });
      })
      .then(function (d) {
        var bytes = atob(d.p12Base64);
        var arr = new Uint8Array(bytes.length);
        for (var i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
        baixarBlob(new Blob([arr], { type: 'application/x-pkcs12' }), 'pdf-assina-DEMONSTRACAO-SEM-VALOR-JURIDICO.p12');
        saida.hidden = false;
        saida.textContent = 'Certificado de DEMONSTRAÇÃO baixado (pdf-assina-DEMONSTRACAO-SEM-VALOR-JURIDICO.p12, sem valor jurídico). Senha: ' + d.passphrase + ', válido até ' + d.certificate.validTo.slice(0, 10) + '. Use-o na aba “Assinar PDF”.';
        carregarAuditoria();
      })
      .catch(function (err) {
        saida.hidden = false;
        saida.textContent = 'Falha ao gerar o certificado: ' + err.message;
      })
      .finally(function () {
        botao.disabled = false;
        botao.textContent = 'Gerar certificado (.p12)';
      });
  });

  /* ---------- trilha de auditoria ---------- */
  function emblema(resultado) {
    if (resultado === 'ok' || resultado === 'valida') return no('span', 'emblema ok', 'ok');
    if (resultado === 'invalida' || resultado === 'sem_assinatura') return no('span', 'emblema erro', resultado);
    return no('span', 'emblema neutro', resultado);
  }
  function linhaMensagem(texto) {
    var tr = no('tr'); var td = no('td', null, texto); td.colSpan = 6; tr.append(td); return tr;
  }
  function carregarAuditoria() {
    $('tabela-auditoria').replaceChildren(
      linhaMensagem('Carregando a trilha de auditoria…'));
    fetch('/api/v1/signatures?limit=20')
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      })
      .then(function (d) {
        var corpo = $('tabela-auditoria');
        if (!d.items || d.items.length === 0) {
          corpo.replaceChildren(linhaMensagem('Nenhuma operação registrada ainda.'));
          return;
        }
        corpo.replaceChildren(...d.items.map(function (it) {
          var tr = no('tr');
          tr.append(no('td', null, it.createdAt.replace('T', ' ').slice(0, 19)),
            no('td', null, it.action),
            no('td', null, it.fileName || '-'),
            no('td', null, it.signerName || '-'));
          var tdEmblema = no('td'); tdEmblema.append(emblema(it.result)); tr.append(tdEmblema);
          var tdHash = no('td'); tdHash.append(no('code', null, (it.fileSha256 || '').slice(0, 16) + '…'));
          tr.append(tdHash);
          return tr;
        }));
      })
      .catch(function () {
        $('tabela-auditoria').replaceChildren(linhaMensagem('Não foi possível carregar a trilha de auditoria.'));
      });
  }
  $('botao-atualizar-auditoria').addEventListener('click', carregarAuditoria);
  carregarAuditoria();
})();
