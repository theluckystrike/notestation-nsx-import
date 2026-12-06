import { describe, expect, it } from 'vitest';
import { App } from 'obsidian-test-mocks/obsidian';
import NotestationNsxImportPlugin from '../src/main';
import { ImportModal } from '../src/modal';
import { MAX_ZIP } from '../src/archive';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import manifest from '../manifest.json';

describe('NotestationNsxImportPlugin', () => {
	it('loads with default settings against an in-memory vault', async () => {
		const app = App.createConfigured__({ files: { 'notes/a.md': '# Hello world' } });
		const plugin = new NotestationNsxImportPlugin(app as never, manifest as never);
		await plugin.loadSettings();
		expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
	});

	it('repairs bad saved settings', () => {
		expect(normalizeSettings({ folder: 5 as never })).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings({ folder: '   ' })).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
	});

	it('clears pro reference on unload', async () => {
		const app = App.createConfigured__({ files: {} });
		const plugin = new NotestationNsxImportPlugin(app as never, manifest as never);
		await plugin.onload();
		expect(plugin.pro).not.toBeNull();
		plugin.onunload();
		expect(plugin.pro).toBeNull();
	});

	it('renders accessible summary and replaces alert errors without stacking', async () => {
		const app = App.createConfigured__({ files: {} });
		const plugin = new NotestationNsxImportPlugin(app as never, manifest as never);
		const modal = new ImportModal(plugin);
		modal.open();
		const summary = modal.contentEl.querySelector('.nsx-summary');
		expect(summary?.getAttribute('aria-live')).toBe('polite');
		expect(Object.getPrototypeOf(modal.mapping)).toBeNull();

		const oversized = { size: MAX_ZIP + 1 } as File;
		await modal.select(oversized);
		await modal.select(oversized);
		const errors = modal.contentEl.querySelectorAll('.nsx-error');
		expect(errors.length).toBe(1);
		expect(errors[0]?.getAttribute('role')).toBe('alert');
		expect(errors[0]?.getAttribute('aria-live')).toBe('assertive');
		expect(errors[0]?.textContent).toContain('20 MiB');
		modal.close();
	});

	it('rejects empty archives with a clear alert and tracks aria-busy', async () => {
		const app = App.createConfigured__({ files: {} });
		const plugin = new NotestationNsxImportPlugin(app as never, manifest as never);
		const modal = new ImportModal(plugin);
		modal.open();
		expect(modal.contentEl.getAttribute('aria-busy')).toBe('false');

		const empty = { size: 0 } as File;
		await modal.select(empty);
		const err = modal.contentEl.querySelector('.nsx-error');
		expect(err?.textContent).toBe('The selected archive is empty.');
		expect(err?.getAttribute('role')).toBe('alert');
		modal.close();
		expect(modal.contentEl.childElementCount).toBe(0);
	});
});
