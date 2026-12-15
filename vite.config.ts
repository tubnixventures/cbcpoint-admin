import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
	plugins: [
		vue(),
		vueDevTools(),
		tailwindcss(),
	],
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url))
		},
	},
	server: {
		proxy: {
			// Core backend (login): wrangler dev default port.
			'/v1': {
				target: process.env.VITE_DEV_CORE_PROXY ?? 'http://127.0.0.1:8787',
				changeOrigin: true,
			},
			// This admin worker: run `wrangler dev --port 8788` in this folder.
			'/api': {
				target: process.env.VITE_DEV_ADMIN_PROXY ?? 'http://127.0.0.1:8788',
				changeOrigin: true,
			},
		},
	},
})
