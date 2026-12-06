import { Modal, Notice, Setting, normalizePath } from 'obsidian';
import { LABELS } from './labels';
import { MAX_ZIP } from './archive';
import { readArchive, type Archive, type Snapshot } from './model';
import { buildPlan, writePlan } from './importer';
import { readSnapshot } from './settings';
import { isPro, proNotice } from './pro';
import type NotestationNsxImportPlugin from './main';

export class ImportModal extends Modal {
 archive: Archive | null = null;
 mapping: Record<string, string> = Object.create(null) as Record<string,string>;
 before: Snapshot | undefined = undefined;
 folder: string;
 busy = false;
 private closed = false;
 private summary?: HTMLElement;
 constructor(readonly owner: NotestationNsxImportPlugin, bytes?: Uint8Array) {
  super(owner.app); this.folder = owner.settings.folder;
  if (bytes) this.archive = readArchive(bytes);
 }
 onOpen(): void { this.closed = false; this.draw(); }
 draw(): void {
  const el = this.contentEl; el.empty(); el.addClass('nsx-import'); el.setAttribute('aria-busy', this.busy ? 'true' : 'false'); this.setTitle(`Import ${LABELS.source} backup`);
  el.createEl('p', { text: `Select one local ${LABELS.archive} archive. Preview the records, then write to a new folder.` });
  const input = el.createEl('input', { type: 'file', cls: 'nsx-file' }); input.accept = '.nsx'; input.setAttribute('aria-label', `${LABELS.archive} archive`);
  input.addEventListener('change', () => { void this.select(input.files?.[0], input); });
  new Setting(el).setName('Output folder').setDesc('Use a new folder name. Existing files stay unchanged.').addText(t => t.setValue(this.folder).onChange(v => { this.folder = v; }));
  this.summary = el.createDiv({ cls: 'nsx-summary', attr: { 'aria-live': 'polite' } });
  if (this.archive) {
   const a = this.archive;
   this.summary.createEl('p', { text: `${a.notes.length} ${a.notes.length === 1 ? 'note' : 'notes'} · ${a.notebooks.length} ${a.notebooks.length === 1 ? 'notebook' : 'notebooks'} · ${a.assets.size} ${a.assets.size === 1 ? 'asset member' : 'asset members'}`, cls: 'nsx-counts' });
   const preview = this.summary.createEl('ul'); for (const n of a.notes.slice(0, 6)) preview.createEl('li', { text: `${n.title} (${a.notebooks.find(b => b.id === n.parent)?.title ?? 'Unfiled'})` });
   if (a.notes.length > 6) this.summary.createEl('p', { text: `Showing first 6 of ${a.notes.length} notes.` });
   for (const b of a.notebooks) new Setting(el).setName(b.title).setDesc('Notebook folder').addText(t => t.setValue(this.mapping[b.id] ?? b.title).onChange(v => { this.mapping[b.id] = v; }));
   const profiles = Object.keys(this.owner.settings.profiles);
   new Setting(el).setName(`Notebook mapping profiles (${LABELS.pro})`).setDesc('Save or load notebook folders by source notebook ID.').addDropdown(d => { d.addOption('', 'Select a profile'); profiles.forEach(p => { d.addOption(p,p); }); d.onChange(p => { if (!isPro()) { proNotice(`Notebook mapping profiles need ${LABELS.pro}.`); return; } if(p) { this.mapping = Object.assign(Object.create(null) as Record<string, string>, this.owner.settings.profiles[p]); this.draw(); } }); });
   let profile = '';
   new Setting(el).setName(`Save mapping profile (${LABELS.pro})`).addText(t => {
    t.setPlaceholder('Profile name').onChange(v => { profile = v; });
    t.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) void this.saveProfile(profile); });
   }).addButton(b => b.setButtonText('Save profile').onClick(() => { void this.saveProfile(profile); }));
   new Setting(el).setName(`Compare later backup (${LABELS.pro})`).setDesc('Select Source snapshot.json from an earlier import. Use a new review folder.');
   const prior = el.createEl('input', { type:'file', cls:'nsx-snapshot' }); prior.accept = '.json'; prior.setAttribute('aria-label','Earlier source snapshot');
   prior.addEventListener('change', () => { void this.selectSnapshot(prior.files?.[0], prior); });
   if (this.before) el.createEl('p', { text:'Source ID comparison is ready. Only added or changed notes go to the review folder.' });
   new Setting(el).addButton(b => b.setButtonText('Create new files').setCta().setDisabled(this.busy).onClick(() => { void this.run(); }));
  } else this.summary.createEl('p', { text:'No archive selected.' });
  el.createEl('p', { text:`Limits: 20 ${LABELS.unit} archive, 100 ${LABELS.unit} expanded data, 5,000 members. Charts and complex tables need manual review.`, cls:'nsx-limits' });
 }
 async select(file?: File, input?: HTMLInputElement): Promise<void> {
  if (!file || this.busy) return;
  try {
   if (file.size === 0) throw new Error('The selected archive is empty.');
   if (file.size > MAX_ZIP) throw new Error('The archive exceeds 20 MiB.');
   const bytes = new Uint8Array(await file.arrayBuffer());
   if (this.closed) return;
   this.archive = readArchive(bytes); this.mapping = Object.create(null) as Record<string, string>; this.before = undefined; this.draw();
  }
  catch(e) { if (input) input.value = ''; this.archive = null; if (!this.closed) { this.draw(); this.error(e); } }
 }
 async saveProfile(name: string): Promise<void> {
  if (!this.archive || this.busy) return;
  // Free users can select the button: it shows what Pro adds and how to get it. No profile is saved.
  if (!isPro()) { proNotice(`Notebook mapping profiles need ${LABELS.pro}.`); return; }
  try { await this.owner.saveProfile(name, this.archive, this.mapping); if (!this.closed) this.draw(); new Notice('Notebook mapping profile saved.'); }
  catch(e) { if (!this.closed) this.error(e); }
 }
 async selectSnapshot(file?: File, input?: HTMLInputElement): Promise<void> {
  if (!file || this.busy) return;
  // Free users can select a snapshot: it shows what Pro adds and how to get it. The snapshot is not read.
  if (!isPro()) { proNotice(`Backup comparison needs ${LABELS.pro}.`); if (input) input.value = ''; return; }
  try {
   if (file.size === 0) throw new Error('The selected snapshot is empty.');
   if (file.size > MAX_ZIP) throw new Error('Snapshot exceeds 20 MiB.');
   const text = await file.text();
   if (this.closed) return;
   this.before = readSnapshot(JSON.parse(text.replace(/^\uFEFF/, '')) as unknown); this.folder = 'Note Station review'; this.draw();
  }
  catch(e) { if (input) input.value = ''; this.before = undefined; if (!this.closed) this.error(e); }
 }
 async run(): Promise<void> {
  if (!this.archive || this.busy) return;
  if (this.before && !isPro()) { proNotice(`Backup comparison needs ${LABELS.pro}.`); return; }
  this.busy = true; this.draw();
  try {
   const plan = buildPlan(this.archive, this.folder, this.mapping, this.before);
   await writePlan(this.app.vault, plan);
   const reportPath = normalizePath(`${plan.folder}/Import report.md`);
   this.owner.lastReportPath = reportPath;
   if (this.closed) return;
   this.contentEl.empty(); this.contentEl.setAttribute('aria-busy', 'false'); this.contentEl.createEl('h2', { text:'Import complete' });
   this.contentEl.createEl('p', { text:`${plan.notes.length} ${plan.notes.length === 1 ? 'note' : 'notes'} and ${plan.assets.length} ${plan.assets.length === 1 ? 'asset' : 'assets'} created in ${plan.folder}.`, attr: { role: 'status', 'aria-live': 'polite' } });
   this.contentEl.createEl('pre', { text: plan.report, cls:'nsx-report', attr: { role: 'region', 'aria-label': 'Import report', tabindex: '0' } });
   new Setting(this.contentEl)
    .addButton(b => b.setButtonText('Copy report').onClick(() => { void this.copyReport(plan.report); }))
    .addButton(b => b.setButtonText('Open import report').setCta().onClick(() => { void this.owner.openReport(reportPath).then(opened => { if (opened) this.close(); }); }));
   new Notice(`${LABELS.source} import complete. Open the import report for review.`);
  } catch(e) { this.busy = false; if (!this.closed) { this.draw(); this.error(e); } } finally { this.busy = false; }
 }
 private async copyReport(report: string): Promise<void> {
  try {
   if (!navigator.clipboard?.writeText) throw new Error('Clipboard is not available.');
   await navigator.clipboard.writeText(report);
   new Notice('Import report copied to clipboard.');
  } catch {
   new Notice('Could not copy import report.');
  }
 }
 private error(e: unknown): void {
  const message = e instanceof Error ? e.message : String(e);
  for (const prev of Array.from(this.contentEl.querySelectorAll('.nsx-error'))) prev.remove();
  this.contentEl.createEl('p', { text: message, cls: 'nsx-error', attr: { role: 'alert', 'aria-live': 'assertive' } });
  new Notice(message);
 }
 onClose(): void { this.closed = true; this.summary = undefined; this.contentEl.empty(); }
}
