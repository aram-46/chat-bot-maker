
export enum MessageSender {
  USER = 'user',
  BOT = 'bot',
  SYSTEM = 'system',
}

export interface ChatMessage {
  id: string;
  sender: MessageSender;
  text: string;
  timestamp: number;
  metadata?: {
    code?: string;
    language?: string;
    image?: string; // base64
    file?: { name: string; url: string; type: string };
    sources?: { title: string; uri: string }[];
    isLoading?: boolean;
  };
}

export type ChatHistory = ChatMessage[];

// --- Integration Types ---
interface IntegrationSettings {
  enabled: boolean;
  systemInstruction?: string;
}

interface TelegramIntegration extends IntegrationSettings {
  token?: string;
  chatId?: string;
}

interface DiscordIntegration extends IntegrationSettings {
  token?: string;
  channelId?: string;
}

interface TwitterIntegration extends IntegrationSettings {
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  accessSecret?: string;
}

interface WebsiteIntegration extends IntegrationSettings {
  apiKey?: string;
  apiUrl?: string;
  groupId?: string;
}


export interface ChatBotProfile {
  id: string;
  name:string;
  description: string;
  logo: string; // base64 or a default icon identifier
  color: string;
  systemInstruction: string;
  model: string;
  useInternet: boolean;
  createdAt: number;
  history: ChatHistory;
  apiKey?: string;
  password?: string;
  website?: string;
  maxOutputTokens?: number;
  resourceWebsites?: string[];
  resourceFiles?: { name: string; content: string; type: string }[];
  theme: {
    primaryColor: string;
    font: string;
    fontSize: number;
  };
  integrations?: {
    telegram: TelegramIntegration;
    discord: DiscordIntegration;
    twitter: TwitterIntegration;
    website: WebsiteIntegration;
  };
}
