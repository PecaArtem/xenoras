document.addEventListener('DOMContentLoaded', () => {
  const burgerBtn = document.getElementById('burgerBtn');
  const mobileNav = document.getElementById('mainNav');

  if (burgerBtn && mobileNav) {
    const setNavState = (open) => {
      burgerBtn.classList.toggle('is-open', open);
      mobileNav.classList.toggle('is-open', open);
      burgerBtn.setAttribute('aria-expanded', String(open));
    };

    burgerBtn.addEventListener('click', () => {
      const isOpen = mobileNav.classList.contains('is-open');
      setNavState(!isOpen);
    });

    mobileNav.querySelectorAll('.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        if (window.innerWidth < 992) {
          setNavState(false);
        }
      });
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth >= 992) {
        setNavState(false);
      }
    });
  }

  const currentPage = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.xs-mobile-nav .nav-link').forEach((link) => {
    const href = link.getAttribute('href');
    const isActive = href === currentPage;
    link.classList.toggle('active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  const mediaPlayerBox = document.getElementById('mediaPlayerBox');
  const mediaBadgeTitle = document.getElementById('mediaBadgeTitle');
  const mediaExternalLink = document.getElementById('mediaExternalLink');
  const mediaCaption = document.getElementById('mediaCaption');

  function escapeAttr(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  if (mediaPlayerBox) {
    const parentHost = window.location.hostname || 'localhost';

    const renderMediaPlayer = (payload) => {
      if (payload?.liveStream?.isLive) {
        const login = payload.liveStream.login;
        mediaPlayerBox.innerHTML =
          `<iframe src="https://player.twitch.tv/?channel=${encodeURIComponent(login)}&parent=${encodeURIComponent(parentHost)}" ` +
          `title="${escapeAttr(payload.liveStream.title || login)}" ` +
          `allowfullscreen></iframe>`;

        if (mediaBadgeTitle) mediaBadgeTitle.textContent = `В эфире: ${payload.liveStream.userName}`;
        if (mediaExternalLink) {
          mediaExternalLink.href = `https://www.twitch.tv/${login}`;
          mediaExternalLink.textContent = 'Открыть на Twitch';
        }
        if (mediaCaption) {
          mediaCaption.textContent = payload.liveStream.title || `Стрим ${payload.liveStream.userName}`;
        }
        return;
      }

      if (payload?.video?.videoId) {
        const vid = payload.video.videoId;
        const title = payload.video.title || 'Последнее видео';
        mediaPlayerBox.innerHTML =
          `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(vid)}" ` +
          `title="${escapeAttr(title)}" ` +
          `allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ` +
          `referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;

        if (mediaBadgeTitle) mediaBadgeTitle.textContent = 'Последнее видео';
        if (mediaExternalLink) {
          mediaExternalLink.href = payload.video.url || `https://www.youtube.com/watch?v=${vid}`;
          mediaExternalLink.textContent = 'Открыть на YouTube';
        }
        if (mediaCaption) {
          mediaCaption.textContent = title;
        }
        return;
      }

      mediaPlayerBox.innerHTML =
        `<div class="d-flex align-items-center justify-content-center h-100 small xs-muted p-3 text-center">` +
        `Сейчас нет активных стримов и не удалось загрузить ролик.` +
        `</div>`;
      if (mediaCaption) mediaCaption.textContent = 'Канал @TeomaTema';
    };

    fetch('/api/media')
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((payload) => {
        renderMediaPlayer(payload);
      })
      .catch(() => {
        mediaPlayerBox.innerHTML =
          `<div class="d-flex align-items-center justify-content-center h-100 small xs-muted p-3 text-center">` +
          `Не удалось получить данные с /api/media` +
          `</div>`;
      });
  }

  const onlineEl = document.getElementById('online-count');
  const versionEl = document.getElementById('server-version');
  const statusLamp = document.getElementById('statusLamp');
  const statusLabel = document.getElementById('statusLabel');

  const setLampState = (state, labelText) => {
    if (statusLamp) {
      statusLamp.classList.remove('is-online', 'is-starting', 'is-offline');
      statusLamp.classList.add(`is-${state}`);
    }
    if (statusLabel && labelText) {
      statusLabel.textContent = labelText;
    }
  };

  if (onlineEl) {
    setLampState('starting', 'Запускается / проверка...');

    fetch('https://api.mcsrvstat.us/3/191.217.211.75:20026')
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        if (data.online) {
          onlineEl.textContent = `${data.players.online} / ${data.players.max}`;
          setLampState('online', 'Работает');
        } else {
          onlineEl.textContent = 'Оффлайн';
          setLampState('offline', 'Остановлен');
        }
        if (versionEl && data.online && data.version) {
          versionEl.textContent = data.version;
        }
      })
      .catch(() => {
        onlineEl.textContent = 'Недоступно';
        setLampState('offline', 'Остановлен');
      });
  }

  const mcChatLog = document.getElementById('mcChatLog');
  const mcPingBtn = document.getElementById('mcPingBtn');
  const mcWaveBtn = document.getElementById('mcWaveBtn');

  if (mcChatLog) {
    const serverFeedEl = document.createElement('div');
    serverFeedEl.className = 'xs-mc-server-feed';
    const userFeedEl = document.createElement('div');
    userFeedEl.className = 'xs-mc-user-feed';

    mcChatLog.innerHTML = '';
    mcChatLog.appendChild(serverFeedEl);
    mcChatLog.appendChild(userFeedEl);

    const getNowHHMM = () => {
      const now = new Date();
      return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    };

    const createMcLine = ({ time, sender, text, muted = false }) => {
      const row = document.createElement('div');
      row.className = 'xs-mc-line d-flex align-items-baseline flex-wrap gap-2';

      const sq = document.createElement('span');
      sq.className = 'xs-mc-sq';
      row.appendChild(sq);

      const timeEl = document.createElement('span');
      timeEl.className = 'xs-mc-time';
      timeEl.textContent = `[${time || getNowHHMM()}]`;
      row.appendChild(timeEl);

      if (muted) {
        const textEl = document.createElement('span');
        textEl.className = 'xs-mc-muted';
        textEl.textContent = text;
        row.appendChild(textEl);
      } else {
        if (sender) {
          const senderEl = document.createElement('span');
          senderEl.className = 'xs-mc-sender';
          senderEl.textContent = `[${sender}]`;
          row.appendChild(senderEl);
        }
        const textEl = document.createElement('span');
        textEl.className = 'xs-mc-text';
        textEl.textContent = text;
        row.appendChild(textEl);
      }

      return row;
    };

    const appendUserLine = (sender, text, muted = false) => {
      userFeedEl.appendChild(createMcLine({ time: getNowHHMM(), sender, text, muted }));
      while (userFeedEl.children.length > 20) {
        userFeedEl.removeChild(userFeedEl.firstChild);
      }
      mcChatLog.scrollTop = mcChatLog.scrollHeight;
    };

    const renderServerMessages = (items) => {
      serverFeedEl.innerHTML = '';
      items.forEach((item) => {
        serverFeedEl.appendChild(createMcLine(item));
      });
      mcChatLog.scrollTop = mcChatLog.scrollHeight;
    };

    let chatInFlight = false;
    const pollServerChat = async () => {
      if (chatInFlight) return;
      chatInFlight = true;
      try {
        const res = await fetch('/api/chat');
        const data = await res.json().catch(() => null);

        if (res.ok && data && data.ok) {
          const messages = Array.isArray(data.messages) ? data.messages : [];
          if (messages.length > 0) {
            renderServerMessages(messages);
          } else {
            renderServerMessages([
              { time: getNowHHMM(), sender: 'Сервер', text: 'Никто ничего не пишет.', muted: true },
            ]);
          }
        } else {
          const reason = (data && data.error) ? data.error : 'Чат сервера временно недоступен.';
          renderServerMessages([
            { time: getNowHHMM(), sender: 'Сервер', text: 'Чат временно недоступен', muted: false },
            { time: getNowHHMM(), text: reason, muted: true },
          ]);
        }
      } catch {
        renderServerMessages([
          { time: getNowHHMM(), sender: 'Сервер', text: 'Чат временно недоступен', muted: false },
          { time: getNowHHMM(), text: 'Не удалось получить ответ от /api/chat.', muted: true },
        ]);
      } finally {
        chatInFlight = false;
      }
    };

    pollServerChat();
    setInterval(pollServerChat, 10000);

    if (mcPingBtn) {
      mcPingBtn.addEventListener('click', () => {
        appendUserLine('Сервер', 'НИЧЕГО');
        pollServerChat();
      });
    }

    if (mcWaveBtn) {
      mcWaveBtn.addEventListener('click', () => {
        appendUserLine('Гость', '*машет в пустоту спавна*');
        appendUserLine('Сервер', 'НИЧЕГО');
      });
    }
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
  const applyCard = applyForm ? applyForm.closest('.card') : null;

  function showApplyFeedback(text, isError = false) {
    if (!applyFeedback) return;
    applyFeedback.textContent = text;
    applyFeedback.classList.remove('d-none', 'text-success', 'text-danger', 'is-animated');
    applyFeedback.classList.add(isError ? 'text-danger' : 'text-success');
    void applyFeedback.offsetWidth;
    applyFeedback.classList.add('is-animated');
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

      if (applySubmitBtn) {
        applySubmitBtn.disabled = true;
        applySubmitBtn.classList.add('is-sending');
        applySubmitBtn.dataset.origText = applySubmitBtn.textContent;
        applySubmitBtn.textContent = 'Отправляем...';
      }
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
          if (applyCard) {
            applyCard.classList.add('is-sent');
            setTimeout(() => applyCard.classList.remove('is-sent'), 1800);
          }
          applyForm.reset();
        } else {
          showApplyFeedback(data.error || 'Ошибка при отправке заявки.', true);
        }
      } catch (error) {
        console.error('Ошибка подключения к бэкенду:', error);
        showApplyFeedback('Не удалось связаться с сервером заявок. Попробуйте позже или напишите в техподдержку.', true);
      } finally {
        if (applySubmitBtn) {
          applySubmitBtn.disabled = false;
          applySubmitBtn.classList.remove('is-sending');
          if (applySubmitBtn.dataset.origText) {
            applySubmitBtn.textContent = applySubmitBtn.dataset.origText;
          }
        }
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