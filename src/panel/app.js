/* pdf-assina — painel de demonstração.
   Vanilla JS, sem dependência externa, sem console.log (regra A39:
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
        saida.textContent = 'Arquivo inválido: ' + f.name + ' — confira o tipo esperado.';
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

  /* ---------- helpers ---------- */
  function mostrarResultado(el, ok, html) {
    el.hidden = false;
    el.className = 'resultado ' + (ok ? 'ok' : 'erro');
    el.innerHTML = html;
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
  function escapar(texto) {
    return String(texto).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- assinar ---------- */
  $('form-assinar').addEventListener('submit', function (e) {
    e.preventDefault();
    var pdf = $('input-pdf').files[0];
    var p12 = $('input-p12').files[0];
    var nome = $('campo-nome').value.trim();
    var resultado = $('resultado-assinar');
    if (!pdf) { mostrarResultado(resultado, false, '<h3>Falta o PDF</h3><p>Escolha o PDF para assinar.</p>'); return; }
    if (!p12) { mostrarResultado(resultado, false, '<h3>Falta o certificado</h3><p>Escolha o arquivo .p12/.pfx do seu certificado digital.</p>'); return; }
    if (!nome) { mostrarResultado(resultado, false, '<h3>Falta o nome</h3><p>Informe o nome do signatário.</p>'); return; }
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
        mostrarResultado(resultado, true,
          '<h3>PDF assinado</h3><p>O download do PDF assinado começou. Verifique a assinatura na aba “Verificar assinatura”.</p>');
        carregarAuditoria();
      })
      .catch(function (err) {
        mostrarResultado(resultado, false, '<h3>Não foi possível assinar</h3><p>' + escapar(err.message) + '</p>');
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
    if (!pdf) { mostrarResultado(resultado, false, '<h3>Falta o PDF</h3><p>Escolha o PDF assinado para verificar.</p>'); return; }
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
        var html = rel.valid
          ? '<h3>Assinatura válida</h3><p>O resumo criptográfico e a assinatura conferem com o certificado. O documento não foi alterado depois da assinatura.</p>'
          : '<h3>Assinatura inválida ou ausente</h3><p>Alguma checagem falhou — veja abaixo o que não conferiu.</p>';
        html += '<ul class="check-lista">';
        rel.checks.forEach(function (c) {
          html += '<li class="' + (c.passed ? 'passou' : 'falhou') + '"><strong>' + escapar(c.name) + ':</strong> ' + escapar(c.detail) + '</li>';
        });
        html += '</ul>';
        if (rel.certificate) {
          html += '<p class="cert-info"><strong>Certificado:</strong> ' + escapar(rel.certificate.subject) +
            '<br><strong>Emissor:</strong> ' + escapar(rel.certificate.issuer) +
            '<br><strong>Validade:</strong> ' + escapar(rel.certificate.validFrom.slice(0, 10)) + ' a ' + escapar(rel.certificate.validTo.slice(0, 10)) +
            (rel.certificate.selfSigned ? ' (autoassinado)' : '') + '</p>';
        }
        if (rel.signingTime) html += '<p><strong>Data da assinatura:</strong> ' + escapar(rel.signingTime) + '</p>';
        if (rel.digestAlgorithm) html += '<p><strong>Resumo:</strong> ' + escapar(rel.digestAlgorithm) + '</p>';
        if (rel.warnings && rel.warnings.length) {
          html += '<div class="avisos"><strong>Avisos:</strong><ul>';
          rel.warnings.forEach(function (w) { html += '<li>' + escapar(w) + '</li>'; });
          html += '</ul></div>';
        }
        mostrarResultado(resultado, rel.valid, html);
        carregarAuditoria();
      })
      .catch(function (err) {
        mostrarResultado(resultado, false, '<h3>Não foi possível verificar</h3><p>' + escapar(err.message) + '</p>');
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
        mostrarResultado(resultado, true, '<h3>Demonstração concluída</h3><p>O PDF de exemplo foi assinado com o certificado de demonstração (autoassinado). Baixe e verifique na aba “Verificar assinatura”.</p>');
        carregarAuditoria();
      })
      .catch(function (err) {
        mostrarResultado(resultado, false, '<h3>Não foi possível demonstrar</h3><p>' + escapar(err.message) + '</p>');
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
        saida.textContent = 'Certificado de DEMONSTRAÇÃO baixado (pdf-assina-DEMONSTRACAO-SEM-VALOR-JURIDICO.p12, sem valor jurídico). Senha: ' + d.passphrase + ' — válido até ' + d.certificate.validTo.slice(0, 10) + '. Use-o na aba “Assinar PDF”.';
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
    if (resultado === 'ok' || resultado === 'valida') return '<span class="emblema ok">ok</span>';
    if (resultado === 'invalida' || resultado === 'sem_assinatura') return '<span class="emblema erro">' + escapar(resultado) + '</span>';
    return '<span class="emblema neutro">' + escapar(resultado) + '</span>';
  }
  function carregarAuditoria() {
    fetch('/api/v1/signatures?limit=20')
      .then(function (resp) { return resp.json(); })
      .then(function (d) {
        var corpo = $('tabela-auditoria');
        if (!d.items || d.items.length === 0) {
          corpo.innerHTML = '<tr><td colspan="6">Nenhuma operação registrada ainda.</td></tr>';
          return;
        }
        corpo.innerHTML = d.items.map(function (it) {
          return '<tr><td>' + escapar(it.createdAt.replace('T', ' ').slice(0, 19)) + '</td>' +
            '<td>' + escapar(it.action) + '</td>' +
            '<td>' + escapar(it.fileName || '—') + '</td>' +
            '<td>' + escapar(it.signerName || '—') + '</td>' +
            '<td>' + emblema(it.result) + '</td>' +
            '<td><code>' + escapar((it.fileSha256 || '').slice(0, 16)) + '…</code></td></tr>';
        }).join('');
      })
      .catch(function () {
        $('tabela-auditoria').innerHTML = '<tr><td colspan="6">Não foi possível carregar a trilha de auditoria.</td></tr>';
      });
  }
  $('botao-atualizar-auditoria').addEventListener('click', carregarAuditoria);
  carregarAuditoria();
})();
