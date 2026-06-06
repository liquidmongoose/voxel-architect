const UI = {
    elements: {},

    init() {
        this.elements = {
            styleOverlay: document.getElementById('style-setup-overlay'),
            listContainer: document.getElementById('screenshot-list'),
            promptInput: document.getElementById('mobile-prompt'),
            triggerBtn: document.getElementById('trigger-btn'),
            overlay: document.getElementById('fullscreen-overlay'),
            fullscreenImg: document.getElementById('fullscreen-img'),
            fullscreenText: document.getElementById('fullscreen-text'),
            themeInput: document.getElementById('theme-input'),
            generateStyleBtn: document.getElementById('generate-style-btn'),
            styleError: document.getElementById('style-error'),
            autoOpenToggle: document.getElementById('auto-open-toggle'),
            memoryToggle: document.getElementById('memory-toggle'),
            captureScreenSelect: document.getElementById('capture-screen-select'),
            saveDropdown: document.getElementById('save-dropdown'),
            themeTitle: document.getElementById('theme-title'),
            creditsDisplay: document.getElementById('credits-display'),
            unlockOverlay: document.getElementById('unlock-overlay'),
            unlockKeyInput: document.getElementById('unlock-key-input'),
            conceptSizeSlider: document.getElementById('concept-size-slider')
        };

        if (this.elements.fullscreenImg) {
            this.elements.fullscreenImg.style.cursor = 'zoom-in';
            this.elements.fullscreenImg.onclick = () => {
                if (typeof App !== 'undefined' && App.openInNewTab) {
                    App.openInNewTab();
                }
            };
        }
    },

    setThemeTitle(text) {
        if (this.elements.themeTitle) {
            this.elements.themeTitle.textContent = text;
            this.elements.themeTitle.title = text;
            this.elements.themeTitle.classList.remove('expanded');
        }
    },

    toggleThemeTitleExpanded() {
        if (this.elements.themeTitle) {
            this.elements.themeTitle.classList.toggle('expanded');
        }
    },

    setAutoOpenToggle(checked) {
        if (this.elements.autoOpenToggle) {
            this.elements.autoOpenToggle.checked = checked;
        }
    },

    setMemoryToggle(checked) {
        if (this.elements.memoryToggle) {
            this.elements.memoryToggle.checked = checked;
        }
    },

    setScreenOptions(screens, selectedId) {
        const el = this.elements.captureScreenSelect;
        const row = document.getElementById('capture-screen-row');
        if (!el || !Array.isArray(screens)) return;

        if (screens.length <= 1) {
            if (row) row.style.display = 'none';
            return;
        }

        el.innerHTML = '';
        screens.forEach(screen => {
            const opt = document.createElement('option');
            opt.value = String(screen.id);
            opt.textContent = screen.name + (screen.primary ? ' (Primary)' : '');
            const isSelected = selectedId != null
                ? String(screen.id) === String(selectedId)
                : screen.primary;
            if (isSelected) opt.selected = true;
            el.appendChild(opt);
        });
        if (row) row.style.display = 'flex';
    },

    setConceptSizeSliderVisible(show) {
        const row = document.getElementById('concept-size-row');
        if (row) row.style.display = show ? 'flex' : 'none';
    },

    setConceptGridSize(size) {
        const grid = document.getElementById('concept-grid');
        if (grid) grid.style.setProperty('--concept-min-size', size + 'px');
    },

    formatTimestamp(ts) {
        if (!ts) return '';
        const date = new Date(ts);
        const now = new Date();
        const isToday = date.getFullYear() === now.getFullYear() &&
                        date.getMonth() === now.getMonth() &&
                        date.getDate() === now.getDate();
        const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        if (isToday) return 'Today, ' + timeStr;
        const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
        return dateStr + ', ' + timeStr;
    },

    renderGeneratedGrid(concepts, imageSize, onShowFullscreen) {
        if (!this.elements.listContainer) return;
        this.elements.listContainer.innerHTML = '';
        if (concepts.length === 0) {
            this.elements.listContainer.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">🎨</div>
                    <p class="empty-state-title">No concepts yet</p>
                    <p class="empty-state-subtitle">Your generated concepts will appear here</p>
                </div>`;
            return;
        }
        const grid = document.createElement('div');
        grid.id = 'concept-grid';
        grid.style.setProperty('--concept-min-size', imageSize + 'px');
        concepts.forEach(concept => {
            const card = document.createElement('div');
            card.className = 'concept-card';
            const img = document.createElement('img');
            img.src = '/outputs/' + concept.conceptFile;
            img.loading = 'lazy';
            img.alt = concept.prompt || '';
            card.appendChild(img);
            card.onclick = () => onShowFullscreen(concept);
            grid.appendChild(card);
        });
        this.elements.listContainer.appendChild(grid);
    },

    showStyleSetup(show = true) {
        if (this.elements.styleOverlay) {
            this.elements.styleOverlay.style.display = show ? 'flex' : 'none';
            if (show) App.renderThemeHistory();
        }
    },

    showUnlockOverlay(show = true) {
        if (this.elements.unlockOverlay) {
            this.elements.unlockOverlay.style.display = show ? 'flex' : 'none';
        }
    },

    updateUsage(usage) {
        if (this.elements.creditsDisplay) {
            const credits = usage.credits;
            this.elements.creditsDisplay.textContent = credits != null
                ? `${credits} credits remaining`
                : '-- credits remaining';
            const empty = credits != null && credits <= 0;
            this.elements.creditsDisplay.style.color = empty ? '#ff453a' : '';
            this.elements.creditsDisplay.style.background = empty ? 'rgba(255, 69, 58, 0.1)' : '';
        }
    },

    updateStyleButton(loading = false) {
        if (this.elements.generateStyleBtn) {
            this.elements.generateStyleBtn.disabled = loading;
            this.elements.generateStyleBtn.textContent = loading ? '⏳ Architect is Writing...' : 'Generate Specification';
        }
    },

    showStyleError(message) {
        if (this.elements.styleError) {
            this.elements.styleError.textContent = message;
            this.elements.styleError.style.display = message ? 'block' : 'none';
        }
    },

    updateActiveTab(activeTab) {
        document.querySelectorAll('.tab').forEach(tab => {
            if (tab.getAttribute('data-tab') === activeTab) {
                tab.classList.add('active');
            } else {
                tab.classList.remove('active');
            }
        });
    },

    setGeneratingState(isGenerating) {
        const header = document.querySelector('header');
        if (header) header.classList.toggle('generating', isGenerating);
    },

    renderScreenshots(screenshots, concepts, selectedScreenshot, isGenerating, onSelect, onDeselect, onShowFullscreen) {
        if (!this.elements.listContainer) return;
        this.elements.listContainer.innerHTML = '';

        const isSelectedView = !!selectedScreenshot;
        this.elements.listContainer.classList.toggle('selected-view', isSelectedView);

        const displayScreenshots = isSelectedView
            ? screenshots.filter(ss => ss.name === selectedScreenshot)
            : screenshots;

        displayScreenshots.forEach(ss => {
            const card = document.createElement('div');
            card.className = 'screenshot-card' + (selectedScreenshot === ss.name ? ' selected' : '');
            card.dataset.cardName = ss.name;
            
            if (!isSelectedView) {
                card.onclick = (e) => {
                    if (e.target.className === 'concept-thumb') return;
                    onSelect(ss.name);
                };
            }

            const imgWrapper = document.createElement('div');
            imgWrapper.className = 'screenshot-img-wrapper';
            
            const img = document.createElement('img');
            let imgSrc = '';
            if (ss.name.startsWith('mc_')) {
                imgSrc = '/outputs/' + ss.name;
            } else if (ss.type === 'minecraft') {
                imgSrc = '/screenshots/' + ss.name;
            } else if (ss.type === 'live' && ss.name.startsWith('live_')) {
                imgSrc = '/live_screenshots/' + ss.name;
            } else {
                imgSrc = '/outputs/' + ss.name;
            }
            img.src = imgSrc;
            img.className = 'screenshot-img';
            imgWrapper.appendChild(img);

            // Badge for visual distinction
            const badge = document.createElement('div');
            const badgeType = ss.type === 'minecraft' ? 'badge-mc' : (ss.type === 'live' ? 'badge-live' : 'badge-upload');
            const badgeLabel = ss.type === 'minecraft' ? '⛏️ MC' : (ss.type === 'live' ? '🖥️ LIVE' : '📤 UPLOAD');
            
            badge.className = 'screenshot-badge ' + badgeType;
            badge.textContent = badgeLabel;
            imgWrapper.appendChild(badge);

            // Deselect button — hidden while generating
            if (isSelectedView && !isGenerating) {
                const closeBtn = document.createElement('div');
                closeBtn.className = 'card-close-btn';
                closeBtn.innerHTML = '&times;';
                closeBtn.onclick = (e) => {
                    e.stopPropagation();
                    onDeselect();
                };
                imgWrapper.appendChild(closeBtn);
            }

            // Generating overlay
            if (isSelectedView && isGenerating) {
                const overlay = document.createElement('div');
                overlay.className = 'generating-overlay';
                const spinner = document.createElement('div');
                spinner.className = 'generating-spinner';
                overlay.appendChild(spinner);
                imgWrapper.appendChild(overlay);
            }

            card.appendChild(imgWrapper);

            // Concepts matching this screenshot
            const relatedConcepts = concepts.filter(c => c.screenshotFile === ss.name);
            if (relatedConcepts.length > 0) {
                const ribbon = document.createElement('div');
                ribbon.className = 'concepts-ribbon';
                relatedConcepts.forEach(c => {
                    const thumb = document.createElement('img');
                    thumb.src = '/outputs/' + c.conceptFile;
                    thumb.className = 'concept-thumb';
                    thumb.onclick = (e) => {
                        e.stopPropagation();
                        onShowFullscreen(c);
                    };
                    ribbon.appendChild(thumb);
                });
                card.appendChild(ribbon);
            }

            const footer = document.createElement('div');
            footer.className = 'card-footer';
            footer.textContent = this.formatTimestamp(ss.timestamp);
            card.appendChild(footer);

            this.elements.listContainer.appendChild(card);
        });
    },

    updateSelectionUI(selectedScreenshot, promptValue = "") {
        const chip = document.getElementById('selection-chip');
        const chipName = document.getElementById('chip-name');
        if (chip && chipName) {
            if (selectedScreenshot) {
                chipName.textContent = selectedScreenshot;
                chip.style.display = 'flex';
            } else {
                chip.style.display = 'none';
            }
        }

        const isLiveRequested = promptValue.toLowerCase().includes("current screen") ||
                              promptValue.toLowerCase().includes("my screen") ||
                              promptValue.toLowerCase().includes("this screen");

        if (this.elements.promptInput) {
            this.elements.promptInput.disabled = false;
        }

        if (this.elements.triggerBtn) {
            const hasContext = selectedScreenshot || (promptValue.trim().length > 0 && isLiveRequested);
            this.elements.triggerBtn.disabled = !hasContext;
        }
    },

    toggleLoadingTrigger(show = true) {
        const trigger = document.getElementById('infinite-scroll-trigger');
        if (trigger) {
            trigger.style.display = show ? 'flex' : 'none';
        }
    },

    updateGenerateButton(loading = false, success = false) {
        if (!this.elements.triggerBtn) return;
        
        if (loading) {
            this.elements.triggerBtn.disabled = true;
            this.elements.triggerBtn.textContent = "⏳...";
        } else if (success) {
            this.elements.triggerBtn.textContent = "✅ Done";
            setTimeout(() => {
                this.elements.triggerBtn.textContent = "🪄 Generate";
                this.elements.triggerBtn.disabled = false;
            }, 2000);
        } else {
            this.elements.triggerBtn.textContent = "🪄 Generate";
            this.elements.triggerBtn.disabled = false;
        }
    },

    toggleImgMode() {
        const zone = document.getElementById('fullscreen-img-zone');
        const btn = document.getElementById('img-mode-btn');
        if (!zone || !btn) return;
        const toFit = zone.classList.toggle('fit-mode');
        btn.textContent = toFit ? '⛶' : '⊡';
    },

    showFullscreen(concept) {
        const zone = document.getElementById('fullscreen-img-zone');
        const btn = document.getElementById('img-mode-btn');
        if (zone) zone.classList.remove('fit-mode');
        if (btn) btn.textContent = '⊡';

        if (this.elements.fullscreenImg) this.elements.fullscreenImg.src = '/outputs/' + concept.conceptFile;

        const meta = document.getElementById('fullscreen-meta');
        if (meta) {
            const hasAny = concept.theme || concept.timestamp || concept.prompt;
            meta.classList.toggle('visible', !!hasAny);
            meta.innerHTML = '';
            if (concept.theme) {
                meta.insertAdjacentHTML('beforeend',
                    `<div class="meta-row"><span class="meta-label">Theme</span><span class="meta-value theme">${concept.theme}</span></div>`);
            }
            if (concept.timestamp) {
                const formatted = this.formatTimestamp(concept.timestamp);
                meta.insertAdjacentHTML('beforeend',
                    `<div class="meta-row"><span class="meta-label">Generated</span><span class="meta-value muted">${formatted}</span></div>`);
            }
            if (concept.prompt) {
                meta.insertAdjacentHTML('beforeend',
                    `<div class="meta-row"><span class="meta-label">Prompt</span><span class="meta-value">${concept.prompt}</span><button class="copy-prompt-btn" onclick="App.copyPrompt(this)">Copy</button></div>`);
            }
        }

        const guideText = document.getElementById('guide-text');
        if (guideText) guideText.textContent = concept.text || '';
        if (this.elements.fullscreenText) {
            this.elements.fullscreenText.style.display = concept.text ? 'block' : 'none';
        }
        if (this.elements.overlay) this.elements.overlay.style.display = 'flex';
        history.pushState({ preview: true }, '');
    },

    closeFullscreen() {
        if (this.elements.overlay) this.elements.overlay.style.display = 'none';
        this.closeSaveDropdown();
        const zone = document.getElementById('fullscreen-img-zone');
        const btn = document.getElementById('img-mode-btn');
        if (zone) zone.classList.remove('fit-mode');
        if (btn) btn.textContent = '⊡';
        const guideText = document.getElementById('guide-text');
        if (guideText) guideText.textContent = '';
    },

    toggleSaveDropdown(event) {
        if (event) event.stopPropagation();
        if (this.elements.saveDropdown) {
            const isVisible = this.elements.saveDropdown.style.display === 'flex';
            this.elements.saveDropdown.style.display = isVisible ? 'none' : 'flex';
        }
    },

    closeSaveDropdown() {
        if (this.elements.saveDropdown) {
            this.elements.saveDropdown.style.display = 'none';
        }
    },

    showCreditBadge(text, isDeduction) {
        const badge = document.getElementById('credit-badge');
        if (!badge) return;
        badge.textContent = text;
        badge.className = '';
        void badge.offsetWidth; // force reflow to restart animation
        badge.classList.add('visible', isDeduction ? 'deducted' : 'no-charge');
        clearTimeout(this._badgeTimer);
        this._badgeTimer = setTimeout(() => { badge.className = ''; }, 2300);
    },

    setShareButton(loading) {
        const btn = document.getElementById('share-btn');
        if (!btn) return;
        btn.textContent = loading ? '⏳ Creating…' : '🔗 Share';
        btn.style.opacity = loading ? '0.5' : '1';
        btn.style.pointerEvents = loading ? 'none' : 'auto';
    },

    showToast(message, duration = 2500) {
        const el = document.getElementById('generation-status');
        if (!el) return;
        el.textContent = message;
        el.classList.add('visible');
        clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(() => {
            el.classList.remove('visible');
            setTimeout(() => { if (!el.classList.contains('visible')) el.textContent = ''; }, 350);
        }, duration);
    },

    setRegenButton(loading) {
        const btn = document.getElementById('regen-btn');
        if (!btn) return;
        btn.textContent = loading ? '⏳...' : '↺ Regen';
        btn.style.opacity = loading ? '0.5' : '1';
        btn.style.pointerEvents = loading ? 'none' : 'auto';
    },

    showGenerationStatus(message) {
        const el = document.getElementById('generation-status');
        if (!el) return;
        el.textContent = message;
        el.classList.add('visible');
    },

    clearGenerationStatus() {
        const el = document.getElementById('generation-status');
        if (!el) return;
        el.classList.remove('visible');
        setTimeout(() => {
            if (!el.classList.contains('visible')) el.textContent = '';
        }, 350);
    },

    showCaptureTip(show) {
        const el = document.getElementById('capture-tip');
        if (el) el.style.display = show ? 'flex' : 'none';
    }
};
