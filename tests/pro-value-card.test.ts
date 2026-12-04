import { describe, expect, it } from 'vitest';
import { Setting } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import {
	PRO_BRAT_CTA_TEXT,
	PRO_SPONSOR_CHECKOUT_URL,
	PRO_VALUE_ACTIVATION_NOTE,
	PRO_VALUE_CTA_TEXT,
	PRO_VALUE_HEADLINE,
	PRO_VALUE_PRIMARY_CTA_TEXT,
} from '../src/license/github-obsidian';
import NotestationNsxImportPlugin from '../src/main';
import { ImportSettingTab } from '../src/settings';
import manifest from '../manifest.json';

function fakePro(active: boolean) {
	return {
		isPro: () => active,
		hasToken: () => active,
		isChecking: () => false,
		getState: () => ({ status: active ? 'pro' : 'signed-out', lastAttemptAt: 0 }),
		onChange: () => () => undefined,
	};
}

describe('ProValueCard in settings', () => {
	it('renders the Pro value card when free and hides it when Pro', () => {
		const app = App.createConfigured__({ files: { 'a.md': '' } });
		const plugin = new NotestationNsxImportPlugin(app as never, manifest as never);
		const tab = new ImportSettingTab(app as never, plugin);
		const row = tab.getSettingDefinitions().find((item) => 'name' in item && item.name === 'Pro catalog value');
		expect(row).toBeDefined();
		if (!row || !('render' in row) || !row.render || !('visible' in row) || !row.visible) throw new Error('Missing Pro value card row');
		expect(row.visible()).toBe(true);
		const setting = new Setting(document.createElement('div'));
		row.render(setting, {} as never);
		expect(setting.settingEl.textContent).toContain(PRO_VALUE_HEADLINE);
		expect(PRO_VALUE_HEADLINE).toBe('One $29 payment unlocks lifetime Pro across 260+ NoteMods plugins');

		const primaryLink = setting.settingEl.querySelector<HTMLAnchorElement>('a.pf-pro-value-card-cta-primary');
		expect(primaryLink?.getAttribute('href')).toBe(PRO_SPONSOR_CHECKOUT_URL);
		expect(primaryLink?.getAttribute('href')).toContain('tier_id=690565');
		expect(primaryLink?.textContent).toBe(PRO_VALUE_PRIMARY_CTA_TEXT);
		expect(primaryLink?.textContent).toBe('Unlock lifetime Pro ($29 once)');

		const features = setting.settingEl.querySelectorAll('ul.pf-pro-value-card-features li');
		expect(features).toHaveLength(3);
		expect(features[0]?.textContent).toContain('mapping profiles');
		expect(features[1]?.textContent).toContain('Source snapshot.json');
		expect(features[2]?.textContent).toContain('review folder');

		const link = setting.settingEl.querySelector<HTMLAnchorElement>('a.pf-pro-value-card-cta');
		expect(link?.getAttribute('href')).toBe('https://notemods.com/pro/go?p=notestation-nsx-import&s=settings');
		expect(link?.textContent).toBe(PRO_VALUE_CTA_TEXT);
		expect(link?.textContent).toBe('Compare all 260+ Pro plugins');

		const bratLink = setting.settingEl.querySelector<HTMLAnchorElement>('a.pf-pro-value-card-brat');
		expect(bratLink?.textContent).toBe(PRO_BRAT_CTA_TEXT);
		expect(bratLink?.textContent).toBe('Install 123+ Bases and MCP plugins via BRAT');

		const activation = setting.settingEl.querySelector('p.pf-pro-value-card-activation');
		expect(activation?.textContent).toBe(PRO_VALUE_ACTIVATION_NOTE);
		expect(activation?.textContent).toBe(
			'Activate instantly with GitHub sign-in below after sponsoring. No license keys to copy.',
		);

		plugin.pro = fakePro(true) as never;
		expect(row.visible()).toBe(false);
	});
});
