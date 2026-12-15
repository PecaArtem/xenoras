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

  const supportForm = document.getElementById('supportForm');
  const supportFeedback = document.getElementById('supportFeedback');

  if (supportForm && supportFeedback) {
    supportForm.addEventListener('submit', (e) => {
      e.preventDefault();

      const nickInput = document.getElementById('playerNick');
      const topicSelect = document.getElementById('supportTopic');
      const messageInput = document.getElementById('supportMessage');

      const nick = nickInput ? nickInput.value.trim() : '';
      const topic = topicSelect ? topicSelect.value : 'Обращение';
      const message = messageInput ? messageInput.value.trim() : '';

      supportFeedback.classList.remove('d-none', 'text-success', 'text-danger');

      if (!nick || !message) {
        supportFeedback.textContent = 'Заполните ник и текст сообщения.';
        supportFeedback.classList.add('text-danger');
        return;
      }

      supportFeedback.textContent = `Обращение по теме «${topic}» от игрока ${nick} подготовлено.`;
      supportFeedback.classList.add('text-success');
      supportForm.reset();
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