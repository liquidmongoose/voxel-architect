const App = {
    state: {
        tabs: {
            all:       { screenshots: [], page: 0, hasMore: true },
            minecraft: { screenshots: [], page: 0, hasMore: true },
            live:      { screenshots: [], page: 0, hasMore: true },
            upload:    { screenshots: [], page: 0, hasMore: true }
        },
        generatedTab: { concepts: [], page: 0, hasMore: true },
        conceptImageSize: parseInt(localStorage.getItem('conceptImageSize') ?? '120', 10),
        isGeneratedLoading: false,
        concepts: [],
        selectedScreenshot: null,
        currentConcept: null,
        isLoading: false,
        activeTab: 'all',
        isGenerating: false,
        isRegenerating: false,
        credits: null,
        hasStyle: false,
        themeLocked: localStorage.getItem('voxelarchitect_theme_lock') === 'true'
    },

    async init() {
        console.log('App initializing...');
        UI.init();
        this.updateThemeLockBtn();

        // Restore active tab from localStorage
        const savedTab = localStorage.getItem('activeTab') || 'all';
        this.state.activeTab = savedTab;
        UI.updateActiveTab(savedTab);
        UI.setConceptSizeSliderVisible(savedTab === 'generated');
        if (UI.elements.conceptSizeSlider) {
            UI.elements.conceptSizeSlider.value = this.state.conceptImageSize;
        }

        await this.fetchUsage();
        
        if (UI.elements.promptInput) {
            UI.elements.promptInput.addEventListener('input', () => {
                this.syncLayout();
                this.render();
            });
        }

        const evtSource = new EventSource("/events");
        evtSource.onmessage = async (event) => {
            const data = JSON.parse(event.data);
            console.log('SSE Event:', data);
            if (data.type === 'GENERATION_STATUS') {
                UI.showGenerationStatus(data.message);
            } else if (data.type === 'NEW_CONCEPT') {
                UI.clearGenerationStatus();
                const sourceScreenshot = this.state.selectedScreenshot;
                this.state.isGenerating = false;
                this.state.isRegenerating = false;
                this.state.selectedScreenshot = null;
                if (UI.elements.promptInput) {
                    UI.elements.promptInput.value = '';
                    this.syncLayout();
                }
                UI.updateGenerateButton(false);
                UI.setRegenButton(false);
                this.state.generatedTab = { concepts: [], page: 0, hasMore: true };
                if (this.state.credits !== null) {
                    this.state.credits = Math.max(0, this.state.credits - 1);
                    UI.updateUsage({ credits: this.state.credits });
                }
                UI.showToast('−1 credit used', 2000);
                await this.fetchConcepts();
                if (this.state.activeTab === 'generated') {
                    await this.fetchGeneratedConcepts(0);
                }
                const newConcept = sourceScreenshot
                    ? this.state.concepts.find(c => c.screenshotFile === sourceScreenshot)
                    : this.state.concepts[0];
                this.fetchUsage();
                if (newConcept) {
                    this.state.currentConcept = newConcept;
                    UI.showFullscreen(newConcept);
                }
            } else if (data.type === 'NEW_SCREENSHOT') {
                Object.values(this.state.tabs).forEach(t => { t.screenshots = []; t.page = 0; t.hasMore = true; });
                this.fetchScreenshots(0);
            } else if (data.type === 'STYLE_UPDATED') {
                this.checkStyle();
            } else if (data.type === 'ERROR') {
                UI.clearGenerationStatus();
                this.state.isGenerating = false;
                this.state.isRegenerating = false;
                UI.setRegenButton(false);
                this.render();
                UI.updateGenerateButton(false);
                UI.showToast('No charge — generation failed', 2500);
                alert('Architect Error: ' + data.message);
            }
        };

        // Drag-and-drop overlay — desktop only
        const dragOverlay = document.getElementById('drag-drop-overlay');
        if (dragOverlay) {
            let dragDepth = 0;

            document.addEventListener('dragenter', (e) => {
                if (!e.dataTransfer?.types.includes('Files')) return;
                if (dragDepth === 0) dragOverlay.classList.add('active');
                dragDepth++;
            });

            document.addEventListener('dragleave', () => {
                if (dragDepth === 0) return;
                dragDepth--;
                if (dragDepth === 0) dragOverlay.classList.remove('active', 'drag-over');
            });

            document.addEventListener('dragover', (e) => {
                if (!e.dataTransfer?.types.includes('Files')) return;
                e.preventDefault();
                dragOverlay.classList.add('drag-over');
            });

            document.addEventListener('drop', async (e) => {
                e.preventDefault();
                dragDepth = 0;
                dragOverlay.classList.remove('active', 'drag-over');
                const file = e.dataTransfer?.files[0];
                if (file && file.type.startsWith('image/')) {
                    await this.handleFile(file);
                }
            });
        }

        window.addEventListener('popstate', () => {
            if (UI.elements.overlay?.style.display === 'flex') {
                UI.closeFullscreen();
            }
        });

        await this.checkStyle();
        await this.fetchConcepts();
        if (savedTab === 'generated') {
            await this.fetchGeneratedConcepts(0);
        } else {
            await this.fetchScreenshots(0);
        }
        await this.loadConfig();
        this.syncLayout();

        // Setup observer AFTER first fetch to prevent race condition
        const trigger = document.getElementById('infinite-scroll-trigger');
        if (trigger && window.IntersectionObserver) {
            const observer = new IntersectionObserver(async (entries) => {
                if (!entries[0].isIntersecting) return;
                if (this.state.activeTab === 'generated') {
                    const gs = this.state.generatedTab;
                    if (gs.hasMore && !this.state.isGeneratedLoading) {
                        await this.fetchGeneratedConcepts(gs.page + 1);
                    }
                } else {
                    const tab = this.state.tabs[this.state.activeTab];
                    if (tab.hasMore && !this.state.isLoading) {
                        await this.fetchScreenshots(tab.page + 1);
                    }
                }
            }, { threshold: 1.0 });
            observer.observe(trigger);
        }
    },

    syncLayout() {
        const textarea = UI.elements.promptInput;
        const header = document.querySelector('header');
        const tabs = document.querySelector('.tabs');
        const main = document.querySelector('main');
        if (!header || !main) return;

        if (textarea) {
            // Reset height to get correct scrollHeight
            textarea.style.height = 'auto';
            
            // Set new height based on content
            const newHeight = Math.min(textarea.scrollHeight, 150);
            textarea.style.height = newHeight + 'px';
            textarea.style.overflowY = textarea.scrollHeight > 150 ? 'auto' : 'hidden';
        }

        // Adjust main margin to prevent overlap
        const headerHeight = header.offsetHeight;
        
        if (tabs) {
            tabs.style.top = headerHeight + 'px';
            const tabsHeight = tabs.offsetHeight;
            const tabsBottom = headerHeight + tabsHeight;
            const conceptRow = document.getElementById('concept-size-row');
            const conceptRowVisible = conceptRow && conceptRow.style.display !== 'none';
            if (conceptRowVisible) {
                conceptRow.style.top = tabsBottom + 'px';
                main.style.marginTop = (tabsBottom + conceptRow.offsetHeight + 10) + 'px';
            } else {
                main.style.marginTop = (tabsBottom + 10) + 'px';
            }
        } else {
            main.style.marginTop = (headerHeight + 10) + 'px';
        }
    },

    async fetchUsage() {
        try {
            console.log('Fetching usage...');
            const usage = await API.getUsage();
            if (usage.error === 'UNAUTHORIZED') {
                UI.showUnlockOverlay(true);
                return;
            }
            UI.showUnlockOverlay(false);
            UI.updateUsage(usage);
            this.state.credits = usage.credits ?? null;
        } catch (err) {
            console.error('fetchUsage error:', err);
        }
    },

    async saveUnlockKey() {
        const input = UI.elements.unlockKeyInput;
        if (!input || !input.value) return alert('Please enter a key');
        
        try {
            const result = await API.saveUnlockKey(input.value);
            if (result.success) {
                UI.showUnlockOverlay(false);
                await this.fetchUsage();
                await this.checkStyle();
            } else {
                alert('Failed to save key');
            }
        } catch (err) {
            console.error('saveUnlockKey error:', err);
            alert('Error saving key: ' + err.message);
        }
    },

    async loadConfig() {
        try {
            console.log('Loading config...');
            const config = await API.getConfig();
            UI.setAutoOpenToggle(config.autoOpenImages);
            UI.setMemoryToggle(config.enableMemory);
            await this.loadScreens(config.captureScreen);
        } catch (err) {
            console.error('loadConfig error:', err);
        }
    },

    async loadScreens(savedCaptureScreen) {
        try {
            const screens = await API.getScreens();
            UI.setScreenOptions(screens, savedCaptureScreen);
            this.maybeShowCaptureTip(screens.length);
        } catch (err) {
            console.error('loadScreens error:', err);
        }
    },

    maybeShowCaptureTip(screenCount) {
        if (screenCount <= 1) return;
        if (localStorage.getItem('voxelarchitect_capture_tip_dismissed')) return;
        UI.showCaptureTip(true);
        this.syncLayout();
    },

    dismissCaptureTip() {
        localStorage.setItem('voxelarchitect_capture_tip_dismissed', '1');
        UI.showCaptureTip(false);
        this.syncLayout();
    },

    async selectCaptureScreen(screenId) {
        try {
            await API.saveConfig({ captureScreen: screenId || null });
        } catch (err) {
            console.error('selectCaptureScreen error:', err);
        }
    },

    async toggleAutoOpen(checked) {
        try {
            console.log('Toggling auto-open:', checked);
            await API.saveConfig({ autoOpenImages: checked });
        } catch (err) {
            console.error('toggleAutoOpen error:', err);
        }
    },

    async toggleMemory(checked) {
        try {
            console.log('Toggling memory:', checked);
            await API.saveConfig({ enableMemory: checked });
        } catch (err) {
            console.error('toggleMemory error:', err);
        }
    },

    async checkStyle() {
        if (this.state.isGeneratingStyle) return;
        try {
            console.log('Checking style...');
            const data = await API.getStyle();
            console.log('Style data:', data);
            if (data && data.content) {
                this.state.hasStyle = true;
                UI.showStyleSetup(false);
                this.updateThemeTitle(data.content);
            } else {
                this.state.hasStyle = false;
                UI.showStyleSetup(true);
            }
        } catch (err) {
            console.error('checkStyle error:', err);
        }
    },

    updateThemeTitle(content) {
        if (!content) {
            // Only set "No Theme Set" if there isn't already a title displayed
            if (!UI.elements.themeTitle || !UI.elements.themeTitle.innerHTML || UI.elements.themeTitle.textContent === 'Loading Theme...') {
                UI.setThemeTitle('No Theme Set');
            }
            return;
        }
        
        let newTitle = 'Current Theme';
        // Try to find the title in the markdown
        const lines = content.split('\n');
        const h1 = lines.find(l => l.startsWith('# '));
        if (h1) {
            newTitle = h1.replace('# ', '').trim();
        } else {
            // Fallback to first non-empty line
            const first = lines.find(l => l.trim().length > 0);
            if (first) newTitle = first.substring(0, 30).trim() + (first.length > 30 ? '...' : '');
        }

        // Strip "Architectural Specification:" prefix (case-insensitive)
        newTitle = newTitle.replace(/^architectural specification:\s*/i, '');

        console.log('Updating theme title to:', newTitle);
        UI.setThemeTitle(newTitle);
        this.syncLayout();
    },

    setThemeLock(locked) {
        this.state.themeLocked = locked;
        localStorage.setItem('voxelarchitect_theme_lock', locked);
        this.updateThemeLockBtn();
    },

    updateThemeLockBtn() {
        const aiPill = document.getElementById('theme-pill-ai');
        const exactPill = document.getElementById('theme-pill-exact');
        if (!aiPill || !exactPill) return;
        aiPill.classList.toggle('active', !this.state.themeLocked);
        exactPill.classList.toggle('active', this.state.themeLocked);
    },

    getRecentThemes() {
        try { return JSON.parse(localStorage.getItem('voxelarchitect_recent_themes') || '[]'); } catch { return []; }
    },

    getFavoriteThemes() {
        try { return JSON.parse(localStorage.getItem('voxelarchitect_favorite_themes') || '[]'); } catch { return []; }
    },

    saveRecentTheme(theme) {
        const recents = this.getRecentThemes().filter(t => t !== theme);
        recents.unshift(theme);
        localStorage.setItem('voxelarchitect_recent_themes', JSON.stringify(recents.slice(0, 5)));
    },

    toggleFavoriteTheme(theme) {
        const favs = this.getFavoriteThemes();
        const idx = favs.indexOf(theme);
        if (idx === -1) { if (favs.length < 10) favs.unshift(theme); }
        else { favs.splice(idx, 1); }
        localStorage.setItem('voxelarchitect_favorite_themes', JSON.stringify(favs));
        this.renderThemeHistory();
    },

    pickTheme(theme) {
        if (UI.elements.themeInput) UI.elements.themeInput.value = theme;
    },

    renderThemeHistory() {
        const container = document.getElementById('theme-history');
        if (!container) return;
        const favs = this.getFavoriteThemes();
        const recents = this.getRecentThemes().filter(t => !favs.includes(t));

        if (favs.length === 0 && recents.length === 0) {
            container.innerHTML = '';
            container.style.display = 'none';
            return;
        }
        container.style.display = 'block';

        const makeItem = (theme, isFav) => {
            const t = theme.replace(/"/g, '&quot;');
            return `<div class="theme-history-item">
                <span class="theme-history-text" onclick="App.pickTheme(&quot;${t}&quot;)">${theme}</span>
                <button class="theme-history-star${isFav ? ' starred' : ''}" onclick="App.toggleFavoriteTheme(&quot;${t}&quot;)">${isFav ? '★' : '☆'}</button>
            </div>`;
        };

        let html = '';
        if (favs.length > 0) {
            html += '<div class="theme-history-label">Favorites</div>';
            html += favs.map(t => makeItem(t, true)).join('');
        }
        if (recents.length > 0) {
            html += '<div class="theme-history-label">Recent</div>';
            html += recents.map(t => makeItem(t, false)).join('');
        }
        container.innerHTML = html;
    },

    async generateStyle() {
        try {
            const theme = UI.elements.themeInput.value;
            if (!theme) return alert('Please enter a theme');

            this.state.isGeneratingStyle = true;
            UI.updateStyleButton(true);
            UI.showStyleError(null);

            console.log('Generating style for theme:', theme, '| locked:', this.state.themeLocked);
            const data = await API.generateStyle(theme, this.state.themeLocked);

            if (data.error) {
                throw new Error(data.error);
            }

            if (data.content) {
                this.saveRecentTheme(theme);
                UI.elements.themeInput.value = ''; // Clear only on success
                UI.showStyleSetup(false);
                this.state.hasStyle = true;
                this.updateThemeTitle(data.content);
                this.fetchUsage();
            }
        } catch (err) {
            console.error('generateStyle error:', err);
            UI.showStyleError('Error: ' + err.message);
        } finally {
            UI.updateStyleButton(false);
            // Small delay before allowing SSE updates to prevent race conditions
            setTimeout(() => { this.state.isGeneratingStyle = false; }, 1000);
        }
    },

    async fetchConcepts() {
        try {
            console.log('Fetching concepts...');
            this.state.concepts = await API.getConcepts();
            console.log(`Received ${this.state.concepts.length} concepts`);
            this.render();
        } catch (err) {
            console.error('fetchConcepts error:', err);
        }
    },

    async fetchScreenshots(page = 0) {
        const tab = this.state.tabs[this.state.activeTab];
        if (this.state.isLoading || !tab.hasMore) return;
        this.state.isLoading = true;
        const activeTab = this.state.activeTab;
        console.log(`Fetching screenshots page ${page} for tab "${activeTab}"...`);
        try {
            const newScreenshots = await API.getScreenshots(page, 10, activeTab);
            console.log(`Received ${newScreenshots.length} screenshots for page ${page} tab "${activeTab}"`);
            if (newScreenshots.length < 10) {
                console.log('No more screenshots to fetch');
                tab.hasMore = false;
            }
            tab.screenshots = [...tab.screenshots, ...newScreenshots];
            tab.page = page;
            this.render();
        } catch (err) {
            console.error('fetchScreenshots error:', err);
        } finally {
            this.state.isLoading = false;
        }
    },

    render() {
        if (this.state.activeTab === 'generated') {
            this.renderGenerated();
            return;
        }
        console.log('Rendering UI...');
        UI.setGeneratingState(this.state.isGenerating);
        const tab = this.state.tabs[this.state.activeTab];

        UI.renderScreenshots(
            tab.screenshots,
            this.state.concepts,
            this.state.selectedScreenshot,
            this.state.isGenerating,
            (name) => this.selectScreenshot(name),
            () => this.deselectScreenshot(),
            (concept) => {
                this.state.currentConcept = concept;
                UI.showFullscreen(concept);
            }
        );
        UI.updateSelectionUI(this.state.selectedScreenshot, UI.elements.promptInput?.value || "");
        UI.toggleLoadingTrigger(tab.hasMore);
        UI.updateActiveTab(this.state.activeTab);
    },

    setTab(tab) {
        console.log('Switching to tab:', tab);
        this.state.activeTab = tab;
        localStorage.setItem('activeTab', tab);
        UI.updateActiveTab(tab);
        UI.setConceptSizeSliderVisible(tab === 'generated');
        this.syncLayout();
        if (tab === 'generated') {
            const gs = this.state.generatedTab;
            if (gs.concepts.length === 0 && gs.hasMore) {
                this.fetchGeneratedConcepts(0);
            } else {
                this.renderGenerated();
            }
        } else {
            const tabState = this.state.tabs[tab];
            if (tabState.screenshots.length === 0 && tabState.hasMore) {
                this.fetchScreenshots(0);
            } else {
                this.render();
            }
        }
    },

    async fetchGeneratedConcepts(page = 0) {
        const gs = this.state.generatedTab;
        if (this.state.isGeneratedLoading || !gs.hasMore) return;
        this.state.isGeneratedLoading = true;
        try {
            const items = await API.getConceptsPage(page, 20);
            if (items.length < 20) gs.hasMore = false;
            gs.concepts = [...gs.concepts, ...items];
            gs.page = page;
            this.renderGenerated();
        } catch (err) {
            console.error('fetchGeneratedConcepts error:', err);
        } finally {
            this.state.isGeneratedLoading = false;
        }
    },

    renderGenerated() {
        UI.renderGeneratedGrid(
            this.state.generatedTab.concepts,
            this.state.conceptImageSize,
            (concept) => {
                this.state.currentConcept = concept;
                UI.showFullscreen(concept);
            }
        );
        UI.toggleLoadingTrigger(this.state.generatedTab.hasMore);
    },

    setConceptImageSize(size) {
        this.state.conceptImageSize = parseInt(size, 10);
        localStorage.setItem('conceptImageSize', size);
        UI.setConceptGridSize(size);
    },

    selectScreenshot(name) {
        console.log('Screenshot selected:', name);
        this.state.selectedScreenshot = name;
        this.render();
    },

    deselectScreenshot() {
        console.log('Screenshot deselected');
        this.state.selectedScreenshot = null;
        this.render();
    },

    async generate() {
        const prompt = UI.elements.promptInput?.value?.trim();
        if (!prompt) {
            UI.showToast('Please enter a prompt before generating.', 3000);
            UI.elements.promptInput?.focus();
            return;
        }
        if (!this.state.hasStyle) {
            UI.showToast('Please set a theme before generating.', 3000);
            UI.showStyleSetup(true);
            return;
        }
        const selectedName = this.state.selectedScreenshot;

        const isLiveRequested = prompt.toLowerCase().includes("current screen") ||
                              prompt.toLowerCase().includes("my screen") ||
                              prompt.toLowerCase().includes("this screen");

        if (!selectedName && !isLiveRequested) {
            UI.showToast('Please select a screenshot first.', 3000);
            return;
        }

        if (isLiveRequested) {
            const confirmed = confirm(
                'This will capture your current screen and send it to the AI.\n\nMake sure your Minecraft build is visible — not your email or other windows.'
            );
            if (!confirmed) return;
        }

        const allLoaded = Object.values(this.state.tabs).flatMap(t => t.screenshots);
        const selected = allLoaded.find(s => s.name === selectedName);
        const imageType = isLiveRequested ? 'live' : (selected ? selected.type : 'minecraft');

        this.state.isGenerating = true;
        this.render();
        UI.updateGenerateButton(true);

        console.log('Sending command:', prompt, 'with screenshot:', selectedName, 'Type:', imageType);
        try {
            const response = await API.sendCommand(prompt, selectedName, imageType);

            if (response.status === 412) {
                this.state.isGenerating = false;
                this.render();
                UI.updateGenerateButton(false);
                alert('No architectural style defined. Please set a theme first.');
                this.checkStyle();
                return;
            }

            if (response.status === 402) {
                this.state.isGenerating = false;
                this.render();
                UI.updateGenerateButton(false);
                UI.showToast('No credits remaining — get more at voxelarchitect.ai', 4000);
                return;
            }

            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                this.state.isGenerating = false;
                this.render();
                UI.updateGenerateButton(false);
                alert(data.error || 'Image generation failed. Please try again.');
                return;
            }

            // Success: SSE NEW_CONCEPT will handle deselect + open fullscreen + credit refresh
        } catch (err) {
            console.error('generate error:', err);
            this.state.isGenerating = false;
            this.render();
            UI.updateGenerateButton(false);
            alert('Failed to send command');
        }
    },

    async captureScreen() {
        const btn = document.getElementById('capture-btn');
        if (btn) { btn.disabled = true; btn.textContent = '⏳...'; }
        try {
            if (this.state.activeTab !== 'live' && this.state.activeTab !== 'all') {
                this.setTab('live');
            }
            const response = await API.captureScreen();
            if (!response.ok) {
                UI.showToast('Screen capture failed');
                return;
            }
            const { name } = await response.json();
            this.state.selectedScreenshot = name;
            this.render();
        } catch (err) {
            console.error('captureScreen error:', err);
            UI.showToast('Screen capture failed');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '🖥️ Capture'; }
        }
    },

    async handleUpload(input) {
        if (!input.files || !input.files[0]) return;
        const file = input.files[0];
        try {
            await this.handleFile(file);
        } finally {
            input.value = '';
        }
    },

    async handleFile(file) {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const response = await API.saveUpload(e.target.result);
                if (!response.ok) {
                    alert('Failed to save image. Please try again.');
                    return;
                }
                const result = await response.json();
                // Switch to upload tab and await the fetch before selecting,
                // so render() sees the screenshots before we mark one as selected.
                this.state.activeTab = 'upload';
                localStorage.setItem('activeTab', 'upload');
                UI.updateActiveTab('upload');
                this.state.tabs.upload = { screenshots: [], page: 0, hasMore: true };
                await this.fetchScreenshots(0);
                this.selectScreenshot(result.name);
            } catch (err) {
                console.error('Upload error:', err);
                alert('Failed to upload image');
            }
        };
        reader.readAsDataURL(file);
    },

    async saveToPhone() {
        if (!this.state.currentConcept) return;
        const concept = this.state.currentConcept;
        const url = '/outputs/' + concept.conceptFile;
        
        const a = document.createElement('a');
        a.href = url;
        a.download = concept.conceptFile;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        UI.closeSaveDropdown();
    },

    async saveToComputer() {
        if (!this.state.currentConcept) return;
        const concept = this.state.currentConcept;
        
        try {
            const result = await API.saveConceptToComputer(concept.id, concept.conceptFile);
            if (result.success) {
                alert('Saved to Pictures folder on computer');
            } else {
                alert('Failed to save to computer');
            }
        } catch (err) {
            alert('Error saving to computer');
        } finally {
            UI.closeSaveDropdown();
        }
    },

    async shareCard() {
        if (!this.state.currentConcept) return;
        const concept = this.state.currentConcept;
        UI.setShareButton(true);

        const img = new Image();
        img.src = '/outputs/' + concept.conceptFile;
        await new Promise((resolve, reject) => {
            if (img.complete && img.naturalWidth > 0) { resolve(); return; }
            img.onload = resolve;
            img.onerror = reject;
        });

        const BAR = Math.round(img.naturalHeight * 0.07);
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight + BAR;
        const ctx = canvas.getContext('2d');

        ctx.drawImage(img, 0, 0);

        ctx.fillStyle = '#1c1c1e';
        ctx.fillRect(0, img.naturalHeight, canvas.width, BAR);

        const fontSize = Math.round(BAR * 0.36);
        const pad = Math.round(BAR * 0.3);
        const midY = img.naturalHeight + BAR / 2;
        ctx.textBaseline = 'middle';

        const brandText = 'voxelarchitect.ai';
        ctx.font = `${Math.round(fontSize * 0.8)}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = '#8e8e93';
        ctx.textAlign = 'right';
        ctx.fillText(brandText, canvas.width - pad, midY);
        const brandWidth = ctx.measureText(brandText).width + pad * 2;

        ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = '#0a84ff';
        ctx.textAlign = 'left';
        const themeText = concept.theme || '';
        const themeWidth = ctx.measureText(themeText).width + pad * 2;
        ctx.fillText(themeText, pad, midY);

        if (concept.prompt) {
            const maxWidth = canvas.width - themeWidth - brandWidth - pad * 2;
            ctx.font = `${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            let text = concept.prompt;
            if (ctx.measureText(text).width > maxWidth) {
                while (text.length > 0 && ctx.measureText(text + '…').width > maxWidth) {
                    text = text.slice(0, -1);
                }
                text += '…';
            }
            ctx.fillText(text, canvas.width / 2, midY);
        }

        // Await toBlob as a Promise — keeps the user gesture context alive for
        // navigator.share() and a.click(), which Android blocks in async callbacks.
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        const fileName = `voxelarchitect-${Date.now()}.png`;
        const file = new File([blob], fileName, { type: 'image/png' });

        try {
            if (navigator.share && navigator.canShare?.({ files: [file] })) {
                try {
                    await navigator.share({ files: [file], title: 'Voxel Architect Concept' });
                    return;
                } catch (err) {
                    if (err.name === 'AbortError') return;
                }
            }

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            UI.showToast('📥 Image saved to Downloads');
        } finally {
            UI.setShareButton(false);
        }
    },

    async regenerate() {
        if (!this.state.currentConcept || this.state.isRegenerating) return;

        if (this.state.credits !== null && this.state.credits <= 0) {
            alert('No credits remaining — purchase a new key to continue.');
            return;
        }

        const { screenshotFile, prompt } = this.state.currentConcept;
        let imageType = 'minecraft';
        if (screenshotFile.startsWith('upload_')) imageType = 'upload';
        else if (screenshotFile.startsWith('captured_')) imageType = 'live';

        this.state.isRegenerating = true;
        UI.setRegenButton(true);

        try {
            const response = await API.sendCommand(prompt || 'GENERATE_AUTO', screenshotFile, imageType);

            if (response.status === 402) {
                alert('No credits remaining — purchase a new key to continue.');
                this.state.isRegenerating = false;
                UI.setRegenButton(false);
                return;
            }

            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                alert(data.error || 'Regeneration failed. Please try again.');
                this.state.isRegenerating = false;
                UI.setRegenButton(false);
                return;
            }

            // SSE GENERATION_STATUS + NEW_CONCEPT will handle the rest
        } catch (err) {
            console.error('regenerate error:', err);
            alert('Failed to start regeneration');
            this.state.isRegenerating = false;
            UI.setRegenButton(false);
        }
    },

    async copyPrompt(btn) {
        const text = this.state.currentConcept?.prompt;
        if (!text) return;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.cssText = 'position:fixed;opacity:0';
                document.body.appendChild(ta);
                ta.focus();
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            if (btn) {
                btn.textContent = 'Copied ✓';
                setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
            }
        } catch (err) {
            console.error('Copy prompt failed:', err);
        }
    },

    async copyBuildingGuide() {
        const text = document.getElementById('guide-text')?.textContent;
        if (!text) return;
        const btn = document.getElementById('copy-guide-btn');
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.cssText = 'position:fixed;opacity:0';
                document.body.appendChild(ta);
                ta.focus();
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            if (btn) {
                btn.textContent = 'Copied ✓';
                setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
            }
        } catch (err) {
            console.error('Copy failed:', err);
        }
    },

    openInNewTab() {
        if (!this.state.currentConcept) return;
        const url = '/outputs/' + this.state.currentConcept.conceptFile;
        window.open(url, '_blank');
    }
};

window.addEventListener('load', () => App.init());
