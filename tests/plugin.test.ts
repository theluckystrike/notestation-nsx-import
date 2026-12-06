import { describe, expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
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

	it('opens and copies the import report after a completed import and registers open-last-import-report command', async () => {
		const app = App.createConfigured__({ files: {} });
		const openFileSpy = vi.fn().mockResolvedValue(undefined);
		vi.spyOn(app.workspace, 'getLeaf').mockReturnValue({ openFile: openFileSpy } as never);
		const plugin = new NotestationNsxImportPlugin(app as never, manifest as never);
		const commands: Array<{ id: string; checkCallback?: (checking: boolean) => boolean }> = [];
		vi.spyOn(plugin, 'addCommand').mockImplementation((cmd) => {
			commands.push(cmd as { id: string; checkCallback?: (checking: boolean) => boolean });
			return cmd;
		});
		await plugin.onload();
		const reportCmd = commands.find((c) => c.id === 'open-last-import-report');
		expect(reportCmd).toBeDefined();
		expect(reportCmd?.checkCallback?.(true)).toBe(false);
		expect(await plugin.openReport('Missing/Import report.md')).toBe(false);

		const bytes = zipSync({
			'config.json': strToU8(JSON.stringify({ note: ['n1'], notebook: ['b1'] })),
			b1: strToU8(JSON.stringify({ title: 'Work' })),
			n1: strToU8(JSON.stringify({ title: 'Plan', parent_id: 'b1', content: '<p>Hello</p>' })),
		});
		const modal = new ImportModal(plugin, bytes);
		modal.folder = 'NSX Export';
		modal.open();
		await modal.run();

		expect(plugin.lastReportPath).toBe('NSX Export/Import report.md');
		expect(reportCmd?.checkCallback?.(true)).toBe(true);
		expect(reportCmd?.checkCallback?.(false)).toBe(true);
		expect(openFileSpy).toHaveBeenCalledTimes(1);

		const buttons = Array.from(modal.contentEl.querySelectorAll<HTMLButtonElement>('button'));
		const copyBtn = buttons.find((b) => b.textContent === 'Copy report');
		const openBtn = buttons.find((b) => b.textContent === 'Open import report');
		expect(copyBtn).toBeDefined();
		expect(openBtn).toBeDefined();

		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
		copyBtn?.click();
		await Promise.resolve();
		expect(writeText).toHaveBeenCalledTimes(1);
		expect(writeText.mock.calls[0]?.[0]).toContain('# Import report');

		openBtn?.click();
		await Promise.resolve();
		expect(openFileSpy).toHaveBeenCalledTimes(2);

		plugin.onunload();
		expect(plugin.lastReportPath).toBeNull();
	});
});
