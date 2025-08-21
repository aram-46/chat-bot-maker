
import { ChatBotProfile } from './types';

export const APP_NAME = "چت بات هوشمند جمینی";

export const API_PROVIDER_CONFIG: Record<string, {name: string, baseUrl: string, docs: string}> = {
  groq: {
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    docs: "https://console.groq.com/keys",
  },
  openrouter: {
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    docs: "https://openrouter.ai/keys",
  },
};

export const MODEL_OPTIONS = [
    {
        provider: "Google Gemini",
        models: [
            { name: 'Gemini 2.5 Flash', value: 'gemini/gemini-2.5-flash' },
        ]
    },
    {
        provider: "Groq",
        models: [
            { name: 'Llama 3 70B', value: 'groq/llama3-70b-8192' },
            { name: 'Llama 3 8B', value: 'groq/llama3-8b-8192' },
            { name: 'Mixtral 8x7B', value: 'groq/mixtral-8x7b-32768' },
            { name: 'Gemma 7B', value: 'groq/gemma-7b-it' },
        ]
    },
    {
        provider: "OpenRouter (Meta)",
        models: [
            { name: 'Llama 3 70B Instruct', value: 'openrouter/meta-llama/Llama-3-70B-Instruct' },
            { name: 'Llama 3 8B Instruct', value: 'openrouter/meta-llama/Llama-3-8B-Instruct' },
        ]
    },
    {
        provider: "OpenRouter (Other)",
        models: [
            { name: 'DeepSeek Coder', value: 'openrouter/deepseek/deepseek-coder' },
            { name: 'Mixtral 8x7B', value: 'openrouter/mistralai/mixtral-8x7b-instruct' },
        ]
    }
];


export const DEFAULT_BOT_PROFILE: Omit<ChatBotProfile, 'id' | 'createdAt' | 'history'> = {
  name: "دستیار پیش‌فرض",
  description: "یک دستیار هوشمند عمومی برای شروع",
  logo: 'default',
  color: 'blue',
  systemInstruction: "شما یک دستیار هوشمند و مفید هستید. همیشه مودب باشید و پاسخ‌های خود را به زبان فارسی ارائه دهید.",
  model: 'gemini/gemini-2.5-flash',
  useInternet: false,
  apiKey: undefined,
  password: undefined,
  website: undefined,
  maxOutputTokens: undefined,
  resourceWebsites: [],
  resourceFiles: [],
  theme: {
    primaryColor: '#3b82f6', // blue-500
    font: 'Vazirmatn',
    fontSize: 16,
  },
  integrations: {
    telegram: { enabled: false, token: '', chatId: '', systemInstruction: '' },
    discord: { enabled: false, token: '', channelId: '', systemInstruction: '' },
    twitter: { enabled: false, apiKey: '', apiSecret: '', accessToken: '', accessSecret: '', systemInstruction: '' },
    website: { enabled: false, apiKey: '', apiUrl: '', groupId: '', systemInstruction: '' },
  }
};

export const BOT_COLORS: { [key: string]: { bg: string; text: string; border: string } } = {
  blue: { bg: 'bg-blue-600', text: 'text-blue-100', border: 'border-blue-500' },
  green: { bg: 'bg-green-600', text: 'text-green-100', border: 'border-green-500' },
  purple: { bg: 'bg-purple-600', text: 'text-purple-100', border: 'border-purple-500' },
  red: { bg: 'bg-red-600', text: 'text-red-100', border: 'border-red-500' },
  yellow: { bg: 'bg-yellow-600', text: 'text-yellow-100', border: 'border-yellow-500' },
  indigo: { bg: 'bg-indigo-600', text: 'text-indigo-100', border: 'border-indigo-500' },
  pink: { bg: 'bg-pink-600', text: 'text-pink-100', border: 'border-pink-500' },
  teal: { bg: 'bg-teal-600', text: 'text-teal-100', border: 'border-teal-500' },
};

export const FONT_OPTIONS = [
  { name: 'وزیرمتن', value: 'Vazirmatn' },
  { name: 'سیستم', value: 'sans-serif' },
  { name: 'مونواسپیس', value: 'monospace' },
];
