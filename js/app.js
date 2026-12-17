document.addEventListener('DOMContentLoaded', () => {
  const onlineEl = document.getElementById('online-count');
  const versionEl = document.getElementById('server-version');

  if (onlineEl) {
    fetch('https://api.mcsrvstat.us/3/191.217.211.75:20026')
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        onlineEl.textContent = data.online
          ? `${data.players.online} / ${data.players.max}`
          : 'Оффлайн';
        if (versionEl && data.online && data.version) {
          versionEl.textContent = data.version;
        }
      })
      .catch(() => {
        onlineEl.textContent = 'Недоступно';
      });
  }

  const searchInput = document.getElementById('ruleSearch');
  const ruleItems = document.querySelectorAll('.xs-rule-item');
  const noRulesMsg = document.getElementById('noRulesMsg');

  if (searchInput && ruleItems.length) {
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      let visibleCount = 0;

      ruleItems.forEach((item) => {
        const match = item.textContent.toLowerCase().includes(q);
        item.classList.toggle('d-none', !match);
        if (match) visibleCount++;
      });

      if (noRulesMsg) {
        noRulesMsg.classList.toggle('d-none', visibleCount > 0);
      }
    });
  }

  const expandBtn = document.getElementById('expandAllRules');
  const collapseBtn = document.getElementById('collapseAllRules');

  if (expandBtn) {
    expandBtn.addEventListener('click', () => {
      document.querySelectorAll('#rulesAcc .accordion-collapse').forEach((el) => {
        bootstrap.Collapse.getOrCreateInstance(el).show();
      });
    });
  }

  if (collapseBtn) {
    collapseBtn.addEventListener('click', () => {
      document.querySelectorAll('#rulesAcc .accordion-collapse').forEach((el) => {
        bootstrap.Collapse.getOrCreateInstance(el).hide();
      });
    });
  }

  const copyIpBtn = document.getElementById('copyIpBtn');
  const serverIpText = document.getElementById('serverIpText');
  const copyIpStatus = document.getElementById('copyIpStatus');

  if (copyIpBtn && serverIpText) {
    copyIpBtn.addEventListener('click', () => {
      const ip = serverIpText.textContent.trim();

      const showCopied = () => {
        if (copyIpStatus) {
          copyIpStatus.textContent = `Скопировано: ${ip}`;
        }
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ip).then(showCopied).catch(() => {
          if (copyIpStatus) {
            copyIpStatus.textContent = 'Не удалось скопировать автоматически — выделите адрес вручную.';
          }
        });
      } else {
        const tempInput = document.createElement('input');
        tempInput.value = ip;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
        showCopied();
      }
    });
  }

  const applyForm = document.getElementById('applyForm');
  const applyFeedback = document.getElementById('applyFeedback');
  const applySubmitBtn = document.getElementById('applySubmitBtn');

  function showApplyFeedback(text, isError = false) {
    if (!applyFeedback) return;
    applyFeedback.textContent = text;
    applyFeedback.classList.remove('d-none', 'text-success', 'text-danger');
    applyFeedback.classList.add(isError ? 'text-danger' : 'text-success');
  }

  if (applyForm) {
    applyForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      const nickname = document.getElementById('applyNick')?.value.trim() || '';
      const name = document.getElementById('applyName')?.value.trim() || '';
      const age = document.getElementById('applyAge')?.value.trim() || '';
      const contact = document.getElementById('applyContact')?.value.trim() || '';
      const source = document.getElementById('applySource')?.value.trim() || '';
      const about = document.getElementById('applyAbout')?.value.trim() || '';

      if (!nickname || !name || !age || !contact || !source || !about) {
        showApplyFeedback('Пожалуйста, заполните все обязательные поля анкеты.', true);
        return;
      }

      if (applySubmitBtn) applySubmitBtn.disabled = true;
      showApplyFeedback('Отправляем заявку...');

      try {
              const response = await fetch('/api/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nickname, name, age, contact, source, about }),
              });

        const data = await response.json();

        if (response.ok && data.ok) {
          showApplyFeedback('Заявка отправлена! Администрация рассмотрит её в ближайшее время.');
          applyForm.reset();
        } else {
          showApplyFeedback(data.error || 'Ошибка при отправке заявки.', true);
        }
      } catch (error) {
        console.error('Ошибка подключения к бэкенду:', error);
        showApplyFeedback('Не удалось связаться с сервером заявок. Попробуйте позже или напишите в техподдержку.', true);
      } finally {
        if (applySubmitBtn) applySubmitBtn.disabled = false;
      }
    });
  }

  const walkCarousel = document.getElementById('walkCarousel');
  const walkCounter = document.getElementById('walkCounter');

  if (walkCarousel && walkCounter) {
    const totalSlides = walkCarousel.querySelectorAll('.carousel-item').length;
    walkCarousel.addEventListener('slid.bs.carousel', (event) => {
      walkCounter.textContent = `Фото ${event.to + 1} / ${totalSlides}`;
    });
  }

  const previewModalEl = document.getElementById('imagePreviewModal');
  const previewImg = document.getElementById('imagePreviewTarget');
  const previewTitle = document.getElementById('imagePreviewTitle');

  if (previewModalEl && previewImg && typeof bootstrap !== 'undefined') {
    const previewModal = new bootstrap.Modal(previewModalEl);

    document.querySelectorAll('.xs-zoomable').forEach((img) => {
      img.addEventListener('click', () => {
        previewImg.src = img.currentSrc || img.src;
        previewImg.alt = img.alt || 'Скриншот Xenoras';
        if (previewTitle) {
          previewTitle.textContent = img.alt || 'Просмотр скриншота';
        }
        previewModal.show();
      });
    });
  }
});