
import { GoogleGenAI, GenerateContentResponse, GroundingChunk, Content, Part } from "@google/genai";
import { type ChatBotProfile, type ChatMessage, MessageSender } from '../types';
import { API_PROVIDER_CONFIG } from "../constants";
import { logger } from "./logger";

const FALLBACK_GEMINI_KEY = process.env.API_KEY;

if (!FALLBACK_GEMINI_KEY) {
  logger.warn("Global Gemini API Key (process.env.API_KEY) is not defined. The app will rely on per-bot API keys for Gemini models.");
}

// --- Helper Functions ---

const parseModel = (modelString: string): { providerId: string; modelName: string } => {
    const parts = modelString.split('/');
    if (parts.length < 2) {
        // Default to gemini for backward compatibility or invalid formats
        return { providerId: 'gemini', modelName: modelString };
    }
    const providerId = parts[0];
    const modelName = parts.slice(1).join('/');
    return { providerId, modelName };
};


const convertHistoryForGemini = (history: ChatMessage[]): Content[] => {
    return history
        .filter(msg => msg.sender === MessageSender.USER || msg.sender === MessageSender.BOT)
        .map((msg) => ({
            role: msg.sender === MessageSender.USER ? 'user' : 'model',
            parts: [{ text: msg.text }],
        }))
        .filter(c => c.parts.every(p => p.text));
};

const augmentSystemInstruction = (botProfile: ChatBotProfile): string => {
    let augmentedInstruction = botProfile.systemInstruction;

    const resourceWebsites = botProfile.resourceWebsites || [];
    if (resourceWebsites.length > 0) {
        const websitesText = resourceWebsites.join(', ');
        augmentedInstruction += `\n\nIMPORTANT CONTEXT: Base your answers on information from the following websites: ${websitesText}.`;
    }

    const resourceFiles = botProfile.resourceFiles || [];
    if (resourceFiles.length > 0) {
        const filesText = resourceFiles.map(f => `File Name: "${f.name}"\nFile Content:\n---\n${f.content}\n---`).join('\n\n');
        augmentedInstruction += `\n\nIMPORTANT CONTEXT: Use the content of the following files as your primary knowledge source. The content is provided below:\n\n${filesText}`;
    }
    
    return augmentedInstruction;
};


const convertHistoryForOpenAI = (history: ChatMessage[], systemInstruction: string) => {
    const messages: { role: 'user' | 'assistant'; content: string }[] = history
        .filter(msg => msg.sender === MessageSender.USER || msg.sender === MessageSender.BOT)
        .map(msg => ({
            role: msg.sender === MessageSender.USER ? 'user' : 'assistant',
            content: msg.text,
        }));
    
    // Add system message if it exists
    const systemMessage = systemInstruction ? [{ role: 'system' as const, content: systemInstruction }] : [];
    
    return [
        ...systemMessage,
        ...messages
    ];
};

// --- Gemini Provider Logic ---

const getGeminiAI = (apiKey?: string): GoogleGenAI | null => {
    const key = apiKey || FALLBACK_GEMINI_KEY;
    if (!key) return null;
    return new GoogleGenAI({ apiKey: key });
};

const testGeminiConnection = async (apiKey?: string): Promise<boolean> => {
    const ai = getGeminiAI(apiKey);
    if (!ai) return false;
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
            config: { thinkingConfig: { thinkingBudget: 0 } }
        });
        return !!response.text;
    } catch (error) {
        logger.error("Gemini API Connection Test Failed:", error);
        return false;
    }
};

const getGeminiResponseStream = async (
    botProfile: ChatBotProfile,
    history: ChatMessage[],
    prompt: string,
    imagePart: { inlineData: { mimeType: string; data: string } } | null,
    onChunk: (chunkText: string) => void,
    onComplete: (fullText: string, sources: { title: string; uri: string }[] | undefined) => void,
    onError: (errorMessage: string) => void
) => {
    const ai = getGeminiAI(botProfile.apiKey);
    if (!ai) {
        onError("کلید API برای Gemini یافت نشد. لطفاً یک کلید در تنظیمات بات وارد کنید یا کلید سراسری را تنظیم نمایید.");
        return;
    }

    try {
        const { modelName } = parseModel(botProfile.model);
        const conversationHistory = convertHistoryForGemini(history);
        const userParts: Part[] = [{ text: prompt }];
        if (imagePart) {
            userParts.unshift(imagePart);
        }
        
        const contents: Content[] = [...conversationHistory, { role: 'user', parts: userParts }];
        
        const systemInstruction = augmentSystemInstruction(botProfile);
        const config: any = { systemInstruction };
        
        if (botProfile.useInternet) config.tools = [{ googleSearch: {} }];
        if (botProfile.maxOutputTokens && botProfile.maxOutputTokens > 0) {
            config.maxOutputTokens = botProfile.maxOutputTokens;
            config.thinkingConfig = { thinkingBudget: Math.floor(botProfile.maxOutputTokens / 2) };
        }

        const responseStream = await ai.models.generateContentStream({ model: modelName, contents, config });

        let fullText = "";
        let sources: { title: string; uri: string }[] | undefined = undefined;

        for await (const chunk of responseStream) {
            const chunkText = chunk.text;
            if (chunkText) {
                fullText += chunkText;
                onChunk(chunkText);
            }
            const groundingMetadata = chunk.candidates?.[0]?.groundingMetadata;
            if (groundingMetadata?.groundingChunks) {
                sources = (groundingMetadata.groundingChunks as GroundingChunk[])
                    .map(gc => gc.web)
                    .filter(web => web && web.uri && web.title) as { title: string; uri: string }[];
            }
        }
        onComplete(fullText, sources);

    } catch (error: any) {
        logger.error("Error in Gemini Stream:", error);
        onError(`خطا در ارتباط با Gemini: ${error.message || 'یک خطای ناشناخته رخ داد.'}`);
    }
};


// --- OpenAI-Compatible Provider Logic ---
type OpenAITextPart = { type: 'text'; text: string };
type OpenAIImagePart = { type: 'image_url'; image_url: { url: string } };
type OpenAIContentPart = OpenAITextPart | OpenAIImagePart;

const getOpenAICompatibleProviderConfig = (providerId: string) => {
    return (API_PROVIDER_CONFIG as Record<string, any>)[providerId];
};

const testOpenAIConnection = async (botProfile: ChatBotProfile): Promise<boolean> => {
    const { providerId, modelName } = parseModel(botProfile.model);
    const providerConfig = getOpenAICompatibleProviderConfig(providerId);

    if (!providerConfig || !botProfile.apiKey) return false;
    
    try {
        const response = await fetch(`${providerConfig.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${botProfile.apiKey}`,
            },
            body: JSON.stringify({
                model: modelName,
                messages: [{ role: 'user', content: 'hello' }],
                max_tokens: 5,
            }),
        });
        if (!response.ok) {
           const errorBody = await response.json();
           throw new Error(errorBody.error?.message || `HTTP error! status: ${response.status}`);
        }
        return true;
    } catch (error) {
        logger.error(`${providerConfig.name} API Connection Test Failed:`, error);
        return false;
    }
};

const getOpenAIResponseStream = async (
    botProfile: ChatBotProfile,
    history: ChatMessage[],
    prompt: string,
    imagePart: { inlineData: { mimeType: string; data: string } } | null,
    onChunk: (chunkText: string) => void,
    onComplete: (fullText: string, sources: undefined) => void,
    onError: (errorMessage: string) => void
) => {
    const { providerId, modelName } = parseModel(botProfile.model);
    const providerConfig = getOpenAICompatibleProviderConfig(providerId);
    
    if (!providerConfig || !botProfile.apiKey) {
        onError(`تنظیمات یا کلید API برای ${providerConfig?.name || providerId} یافت نشد.`);
        return;
    }
    
    const augmentedSystemInstruction = augmentSystemInstruction(botProfile);
     const messages: ({
        role: 'user' | 'assistant' | 'system';
        content: string | OpenAIContentPart[];
    })[] = convertHistoryForOpenAI(history, augmentedSystemInstruction);

    // OpenAI-compatible multi-modal message
    const userMessageContent: OpenAIContentPart[] = [{ type: 'text', text: prompt }];
    if (imagePart) {
       // Only add image if the provider is known to support it via this format
       if (providerId === 'openrouter') { 
           userMessageContent.push({ type: 'image_url', image_url: { url: `data:${imagePart.inlineData.mimeType};base64,${imagePart.inlineData.data}` } });
       } else {
           logger.warn(`Image uploads may not be supported for ${providerConfig.name} via this client and will be ignored.`);
       }
    }
    
    const finalContent: string | OpenAIContentPart[] = userMessageContent.length === 1 && userMessageContent[0].type === 'text'
        ? userMessageContent[0].text
        : userMessageContent;

    messages.push({ role: 'user', content: finalContent });

    try {
        const response = await fetch(`${providerConfig.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${botProfile.apiKey}`,
            },
            body: JSON.stringify({
                model: modelName,
                messages: messages,
                stream: true,
                max_tokens: botProfile.maxOutputTokens > 0 ? botProfile.maxOutputTokens : undefined,
            }),
        });

        if (!response.ok) {
            const errorBody = await response.json();
            throw new Error(errorBody.error?.message || `HTTP error! status: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("Could not read response stream.");

        const decoder = new TextDecoder();
        let fullText = "";
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || ''; // Keep the last, potentially incomplete line

            for (const line of lines) {
                if (line.trim().startsWith('data: ')) {
                    const data = line.trim().substring(6);
                    if (data === '[DONE]') {
                        break;
                    }
                    try {
                        const json = JSON.parse(data);
                        const content = json.choices[0]?.delta?.content;
                        if (content) {
                            fullText += content;
                            onChunk(content);
                        }
                    } catch (e) {
                       logger.error("Error parsing stream JSON", { data, error: e });
                    }
                }
            }
        }
        onComplete(fullText, undefined);

    } catch (error: any) {
        logger.error(`Error in ${providerConfig.name} Stream:`, error);
        onError(`خطا در ارتباط با ${providerConfig.name}: ${error.message || 'یک خطای ناشناخته رخ داد.'}`);
    }
};

// --- Public Service Interface ---

export const testApiConnection = async (botProfile: ChatBotProfile): Promise<boolean> => {
    const { providerId } = parseModel(botProfile.model);
    
    if (providerId === 'gemini') {
        return testGeminiConnection(botProfile.apiKey);
    }
    
    const providerConfig = getOpenAICompatibleProviderConfig(providerId);
    if (providerConfig) {
        return testOpenAIConnection(botProfile);
    }
    
    logger.error(`Unknown provider for connection test: ${providerId}`);
    return false;
};

/**
 * Mocks testing a connection to an external integration service.
 * In a real application, this would make an API call to the respective service.
 * @param service - The name of the service (e.g., 'telegram', 'discord').
 * @param credentials - The credentials to test.
 * @returns A promise that resolves to true (success) or false (failure).
 */
export const testIntegrationConnection = async (service: string, credentials: any): Promise<boolean> => {
    logger.info(`Testing integration connection for ${service}`, credentials);
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    // Mock logic: succeed if required fields are not empty
    switch(service) {
        case 'telegram':
            return !!credentials.token && !!credentials.chatId;
        case 'discord':
            return !!credentials.token && !!credentials.channelId;
        case 'twitter':
            return !!credentials.apiKey && !!credentials.apiSecret && !!credentials.accessToken && !!credentials.accessSecret;
        case 'website':
            return !!credentials.apiKey && !!credentials.apiUrl;
        default:
            return false;
    }
};


export const getResponseStream = (
    botProfile: ChatBotProfile,
    history: ChatMessage[],
    prompt: string,
    imagePart: { inlineData: { mimeType: string; data: string } } | null,
    onChunk: (chunkText: string) => void,
    onComplete: (fullText: string, sources: { title: string; uri: string }[] | undefined) => void,
    onError: (errorMessage: string) => void
) => {
    const { providerId } = parseModel(botProfile.model);
    
    if (providerId === 'gemini') {
        return getGeminiResponseStream(botProfile, history, prompt, imagePart, onChunk, onComplete, onError);
    }
    
    const providerConfig = getOpenAICompatibleProviderConfig(providerId);
    if (providerConfig) {
        if (botProfile.useInternet) {
            logger.warn(`'Search Internet' is a Gemini-specific feature and will be ignored for ${providerConfig.name}.`);
        }
        return getOpenAIResponseStream(botProfile, history, prompt, imagePart, onChunk, onComplete, onError);
    }

    onError(`سرویس‌دهنده هوش مصنوعی (${providerId}) پشتیبانی نمی‌شود.`);
};
