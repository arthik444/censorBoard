const API_BASE = 'http://localhost:8000';

export const api = {
    async uploadVideo(file: File) {
        const formData = new FormData();
        formData.append('file', file);

        const response = await fetch(`${API_BASE}/upload-video`, {
            method: 'POST',
            body: formData,
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Upload failed');
        }

        return response.json();
    },

    async autoDetect(videoId: string) {
        const response = await fetch(`${API_BASE}/auto-detect/${videoId}`, {
            method: 'POST',
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Detection failed');
        }

        return response.json();
    },

    async addManualAction(videoId: string, action: {
        time_range: { start: number; end: number };
        bbox?: { x: number; y: number; w: number; h: number };
        action: string;
        replacement_description?: string;
    }) {
        const response = await fetch(`${API_BASE}/manual-action/${videoId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(action),
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Action failed');
        }

        return response.json();
    },

    async buildRemediationPlan(videoId: string) {
        const response = await fetch(`${API_BASE}/results/${videoId}`, {
            method: 'POST',
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Plan building failed');
        }

        return response.json();
    },

    async getResults(videoId: string) {
        const response = await fetch(`${API_BASE}/results/${videoId}`);

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Failed to get results');
        }

        return response.json();
    },
};
