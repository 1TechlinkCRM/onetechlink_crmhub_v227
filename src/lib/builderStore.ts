export const AUDIENCE_TAG_OPTIONS = ['VIP', 'Hot Lead', 'Newsletter', 'Course Interest', 'Promo', 'Re-engage', 'New', 'Loyal', 'Students', 'Prospects', 'Leads'];

// ─── Design theme (shared by email / newsletter / landing page / forms) ───
export interface DesignTheme {
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: string;
  buttonRadius: number;
}

export const DEFAULT_THEME: DesignTheme = {
  primaryColor: '#2563eb',
  backgroundColor: '#ffffff',
  textColor: '#111827',
  fontFamily: 'Arial',
  buttonRadius: 8
};

export const FONT_OPTIONS = ['Arial', 'Georgia', 'Verdana', 'Trebuchet MS', 'Times New Roman', 'Courier New'];

// ─── Content blocks (email / newsletter / landing page) ───
export type BlockType = 'header' | 'text' | 'image' | 'button' | 'divider' | 'columns' | 'form' | 'footer';

export interface DesignBlock {
  id: string;
  type: BlockType;
  title?: string;
  text?: string;
  imageUrl?: string;
  imageAlt?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  align?: 'left' | 'center' | 'right';
  columns?: {title: string;text: string;}[];
}

export interface CampaignDesign {
  kind: 'Email' | 'Newsletter' | 'Landing Page';
  subject: string;
  preheader: string;
  theme: DesignTheme;
  blocks: DesignBlock[];
  // Landing page extras
  slug?: string;
  landingPageId?: string;
}

export function newBlockId(): string {
  return `blk_${Math.random().toString(36).slice(2, 10)}`;
}

export function createBlock(type: BlockType): DesignBlock {
  switch (type) {
    case 'header':
      return { id: newBlockId(), type, title: 'Your headline goes here', text: 'A short supporting sentence', align: 'center' };
    case 'text':
      return { id: newBlockId(), type, text: 'Write your message here. Click to edit this text block.', align: 'left' };
    case 'image':
      return { id: newBlockId(), type, imageUrl: "https://images.unsplash.com/photo-1530641269405-baa2298c4ba2", imageAlt: 'Laptop with code on screen', align: 'center' };
    case 'button':
      return { id: newBlockId(), type, buttonLabel: 'Get Started', buttonUrl: '#', align: 'center' };
    case 'divider':
      return { id: newBlockId(), type };
    case 'columns':
      return { id: newBlockId(), type, columns: [{ title: 'Feature one', text: 'Describe the first benefit.' }, { title: 'Feature two', text: 'Describe the second benefit.' }] };
    case 'form':
      return { id: newBlockId(), type, title: 'Sign up today', buttonLabel: 'Submit' };
    case 'footer':
    default:
      return { id: newBlockId(), type: 'footer', text: 'You are receiving this because you subscribed. Unsubscribe anytime.', align: 'center' };
  }
}

export function defaultDesign(kind: CampaignDesign['kind']): CampaignDesign {
  const base: CampaignDesign = { kind, subject: '', preheader: '', theme: { ...DEFAULT_THEME }, blocks: [] };
  if (kind === 'Landing Page') {
    base.blocks = [createBlock('header'), createBlock('image'), createBlock('columns'), createBlock('form'), createBlock('footer')];
  } else if (kind === 'Newsletter') {
    base.blocks = [createBlock('header'), createBlock('text'), createBlock('image'), createBlock('columns'), createBlock('button'), createBlock('footer')];
  } else {
    base.blocks = [createBlock('header'), createBlock('text'), createBlock('button'), createBlock('footer')];
  }
  return base;
}

// Campaign body is stored as JSON inside the existing campaigns.body column.
const DESIGN_PREFIX = '__DESIGN__';

export function serializeDesign(design: CampaignDesign): string {
  return DESIGN_PREFIX + JSON.stringify(design);
}

export function parseDesign(body?: string | null): CampaignDesign | null {
  if (!body || !body.startsWith(DESIGN_PREFIX)) return null;
  try {
    return JSON.parse(body.slice(DESIGN_PREFIX.length)) as CampaignDesign;
  } catch {
    return null;
  }
}

// ─── Landing pages store (localStorage so campaign-created pages show in Landing Pages) ───
export type LandingPageStatus = 'Published' | 'Draft' | 'Archived';

export interface StoredLandingPage {
  id: string;
  name: string;
  url: string;
  status: LandingPageStatus;
  visits: number;
  conversions: number;
  brand: string;
  campaign: string;
  campaignNumber?: string;
  source: 'Direct' | 'Campaign';
  createdAt: string;
  lastModified: string;
  template: string;
  design: CampaignDesign;
}

const LP_KEY = 'crm_landing_pages_v1';
const LP_EVENT = 'crm-landing-pages-changed';

export function loadLandingPages(): StoredLandingPage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LP_KEY);
    return raw ? JSON.parse(raw) as StoredLandingPage[] : [];
  } catch {
    return [];
  }
}

export function saveLandingPages(pages: StoredLandingPage[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LP_KEY, JSON.stringify(pages));
  window.dispatchEvent(new Event(LP_EVENT));
}

export function upsertLandingPage(page: StoredLandingPage): void {
  const all = loadLandingPages();
  const idx = all.findIndex((p) => p.id === page.id);
  if (idx >= 0) all[idx] = page;else all.unshift(page);
  saveLandingPages(all);
}

export function removeLandingPage(id: string): void {
  saveLandingPages(loadLandingPages().filter((p) => p.id !== id));
}

export function subscribeLandingPages(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(LP_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(LP_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// ─── Forms & Surveys store ───
export type FieldType = 'short_text' | 'long_text' | 'email' | 'phone' | 'dropdown' | 'multiple_choice' | 'checkbox' | 'rating' | 'nps' | 'yes_no' | 'date';

export interface FormField {
  id: string;
  type: FieldType;
  label: string;
  required: boolean;
  options?: string[];
}

export interface FormDesign {
  title: string;
  description: string;
  submitLabel: string;
  thankYouMessage: string;
  theme: DesignTheme;
  fields: FormField[];
}

export const FIELD_TYPES: {type: FieldType;label: string;icon: string;}[] = [
{ type: 'short_text', label: 'Short Text', icon: 'Bars2Icon' },
{ type: 'long_text', label: 'Long Text', icon: 'Bars3BottomLeftIcon' },
{ type: 'email', label: 'Email', icon: 'EnvelopeIcon' },
{ type: 'phone', label: 'Phone', icon: 'PhoneIcon' },
{ type: 'dropdown', label: 'Dropdown', icon: 'ChevronDownIcon' },
{ type: 'multiple_choice', label: 'Multiple Choice', icon: 'ListBulletIcon' },
{ type: 'checkbox', label: 'Checkboxes', icon: 'CheckCircleIcon' },
{ type: 'rating', label: 'Star Rating', icon: 'StarIcon' },
{ type: 'nps', label: 'NPS (0-10)', icon: 'ChartBarIcon' },
{ type: 'yes_no', label: 'Yes / No', icon: 'HandThumbUpIcon' },
{ type: 'date', label: 'Date', icon: 'CalendarIcon' }];


export function newFieldId(): string {
  return `fld_${Math.random().toString(36).slice(2, 10)}`;
}

export function createField(type: FieldType): FormField {
  const meta = FIELD_TYPES.find((f) => f.type === type);
  const field: FormField = { id: newFieldId(), type, label: meta ? `${meta.label} question` : 'Question', required: false };
  if (type === 'dropdown' || type === 'multiple_choice' || type === 'checkbox') field.options = ['Option 1', 'Option 2', 'Option 3'];
  if (type === 'email') field.label = 'Email address';
  if (type === 'phone') field.label = 'Phone number';
  if (type === 'rating') field.label = 'How would you rate your experience?';
  if (type === 'nps') field.label = 'How likely are you to recommend us to a friend?';
  return field;
}

export function defaultFormDesign(kind: 'Form' | 'Survey'): FormDesign {
  if (kind === 'Survey') {
    return {
      title: 'Customer Satisfaction Survey',
      description: 'Help us improve by answering a few quick questions.',
      submitLabel: 'Submit Survey',
      thankYouMessage: 'Thank you for your feedback!',
      theme: { ...DEFAULT_THEME },
      fields: [createField('rating'), createField('nps'), { ...createField('long_text'), label: 'What could we do better?' }]
    };
  }
  return {
    title: 'Contact Us',
    description: 'Fill in the form below and we will get back to you shortly.',
    submitLabel: 'Submit',
    thankYouMessage: 'Thanks! We have received your details.',
    theme: { ...DEFAULT_THEME },
    fields: [{ ...createField('short_text'), label: 'Full name', required: true }, { ...createField('email'), required: true }, { ...createField('long_text'), label: 'Message' }]
  };
}

export interface StoredForm {
  id: string;
  name: string;
  kind: 'Form' | 'Survey';
  status: 'Active' | 'Draft' | 'Archived';
  brand: string;
  submissions: number;
  sentTo: number;
  audienceTags: string[];
  createdAt: string;
  lastModified: string;
  design: FormDesign;
}

const FORM_KEY = 'crm_custom_forms_v1';
const FORM_EVENT = 'crm-custom-forms-changed';

export function loadCustomForms(): StoredForm[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FORM_KEY);
    return raw ? JSON.parse(raw) as StoredForm[] : [];
  } catch {
    return [];
  }
}

export function saveCustomForms(forms: StoredForm[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(FORM_KEY, JSON.stringify(forms));
  window.dispatchEvent(new Event(FORM_EVENT));
}

export function upsertCustomForm(form: StoredForm): void {
  const all = loadCustomForms();
  const idx = all.findIndex((f) => f.id === form.id);
  if (idx >= 0) all[idx] = form;else all.unshift(form);
  saveCustomForms(all);
}

export function removeCustomForm(id: string): void {
  saveCustomForms(loadCustomForms().filter((f) => f.id !== id));
}

export function subscribeCustomForms(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(FORM_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(FORM_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}