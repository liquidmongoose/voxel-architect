const API = {
    // Automatically use the host that served the page
    baseUrl: window.location.origin,

    async getStyle() {
        const response = await fetch(`${this.baseUrl}/api/style`);
        return await response.json();
    },

    async generateStyle(theme, locked = false) {
        const response = await fetch(`${this.baseUrl}/api/style`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ theme, locked })
        });
        return await response.json();
    },

    async getConcepts() {
        const response = await fetch(`${this.baseUrl}/api/concepts`);
        return await response.json();
    },

    async getConceptsPage(page = 0, limit = 20) {
        const params = new URLSearchParams({ page, limit });
        const response = await fetch(`${this.baseUrl}/api/concepts?${params}`);
        return await response.json();
    },

    async getScreenshots(page = 0, limit = 10, type = null) {
        const params = new URLSearchParams({ page, limit });
        if (type && type !== 'all') params.set('type', type);
        const response = await fetch(`${this.baseUrl}/api/screenshots?${params}`);
        return await response.json();
    },

    async sendCommand(prompt, screenshot, imageType = 'minecraft') {
        const response = await fetch(`${this.baseUrl}/api/command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt, screenshot, imageType })
        });
        return response;
    },

    async saveUpload(image) {
        const response = await fetch(`${this.baseUrl}/api/command/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image })
        });
        return response;
    },

    async sendUpload(prompt, image) {
        const response = await fetch(`${this.baseUrl}/api/command/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt, image, imageType: 'upload' })
        });
        return response;
    },

    async getConfig() {
        const response = await fetch(`${this.baseUrl}/api/config`);
        return await response.json();
    },

    async getScreens() {
        const response = await fetch(`${this.baseUrl}/api/config/screens`);
        return await response.json();
    },

    async getUsage() {
        const response = await fetch(`${this.baseUrl}/api/config/usage`);
        if (response.status === 401 || response.status === 403) {
            return { error: 'UNAUTHORIZED' };
        }
        if (response.status === 402) {
            return { credits: 0 };
        }
        return await response.json();
    },

    async saveConfig(config) {
        const response = await fetch(`${this.baseUrl}/api/config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config)
        });
        return await response.json();
    },

    async saveUnlockKey(unlockKey) {
        const response = await fetch(`${this.baseUrl}/api/config/key`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ unlockKey })
        });
        return await response.json();
    },

    async captureScreen() {
        const response = await fetch(`${this.baseUrl}/api/screenshots/capture`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        });
        return response;
    },

    async saveConceptToComputer(id, fileName) {
        const response = await fetch(`${this.baseUrl}/api/concepts/${id}/save-computer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileName })
        });
        return await response.json();
    }
};
