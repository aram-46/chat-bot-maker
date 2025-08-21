
import React, { useState, useEffect, useCallback, useRef, FC, ReactNode, useMemo } from 'react';
import { ChatBotProfile, ChatMessage, MessageSender, ChatHistory } from './types';
import { BOT_COLORS, DEFAULT_BOT_PROFILE, FONT_OPTIONS, MODEL_OPTIONS, API_PROVIDER_CONFIG } from './constants';
import * as aiService from './services/aiService';
import { logger } from './services/logger';

// Custom hook for state persistence in localStorage
function usePersistentState<T,>(key: string, initialState: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [state, setState] = useState<T>(() => {
    try {
      const storedValue = window.localStorage.getItem(key);
      if (storedValue) {
        let parsed = JSON.parse(storedValue);
        // Migration for old bots and ensuring new fields exist
        if (Array.isArray(parsed)) {
            return parsed.map(bot => {
                const newBot = {...DEFAULT_BOT_PROFILE, ...bot};
                 // Ensure integrations object exists
                if (!newBot.integrations) {
                    newBot.integrations = DEFAULT_BOT_PROFILE.integrations;
                }
                if(bot.model && !bot.model.includes('/')) {
                    newBot.model = `gemini/${bot.model}`;
                }
                return newBot;
            }) as T;
        }
        return parsed;
      }
      return initialState;
    } catch (error) {
      logger.error('Failed to parse from localStorage', error);
      return initialState;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(state));
    } catch (error) {
      logger.error('Failed to save to localStorage', error);
    }
  }, [key, state]);

  return [state, setState];
}

// --- Helper UI Components ---

const Icon: FC<{ name: string; className?: string; }> = ({ name, className }) => <i className={`fa-solid fa-${name} ${className}`}></i>;

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}
const Modal: FC<ModalProps> = ({ isOpen, onClose, title, children }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black bg-opacity-70 z-50 flex justify-center items-center p-4" onClick={onClose}>
      <div className="bg-gray-800 rounded-lg shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-gray-800/80 backdrop-blur-sm z-10 flex justify-between items-center border-b border-gray-700 p-4">
          <h2 className="text-xl font-bold gradient-text">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
            <Icon name="xmark" className="text-2xl" />
          </button>
        </div>
        <div className="p-6">
            {children}
        </div>
      </div>
    </div>
  );
};


interface CodeBlockProps {
  code: string;
  language?: string;
}
const CodeBlock: FC<CodeBlockProps> = ({ code, language }) => {
    const [copied, setCopied] = useState(false);
    const handleCopy = () => {
        navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="bg-gray-900 rounded-lg my-2 relative">
            <div className="flex justify-between items-center px-4 py-2 bg-gray-700 rounded-t-lg">
                <span className="text-xs font-sans text-gray-400">{language || 'کد'}</span>
                <button onClick={handleCopy} className="text-gray-400 hover:text-white text-xs flex items-center gap-2">
                    {copied ? <><Icon name="check" /> کپی شد</> : <><Icon name="copy" /> کپی</>}
                </button>
            </div>
            <pre className="p-4 text-sm overflow-x-auto text-left" dir="ltr">
                <code className={`language-${language}`}>{code}</code>
            </pre>
        </div>
    );
};


interface MessageBubbleProps {
  message: ChatMessage;
  searchQuery?: string;
}
const MessageBubble: FC<MessageBubbleProps> = ({ message, searchQuery }) => {
    const isUser = message.sender === MessageSender.USER;
    const isSystem = message.sender === MessageSender.SYSTEM;
    const [copied, setCopied] = useState(false);

    const handleCopy = () => {
        navigator.clipboard.writeText(message.text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const codeMatch = message.text.match(/```(\w*)\n([\s\S]*?)```/s);

    const HighlightedText: FC<{text: string; query?: string}> = ({text, query}) => {
        if (!query) return <>{text}</>;
        const parts = text.split(new RegExp(`(${query})`, 'gi'));
        return <>
            {parts.map((part, i) =>
                part.toLowerCase() === query.toLowerCase() ? (
                    <mark key={i} className="bg-yellow-500 text-black px-0 rounded">{part}</mark>
                ) : (
                    <span key={i}>{part}</span>
                )
            )}
        </>;
    };

    if (isSystem) {
        return (
            <div className="flex justify-center items-center my-4">
                <div className="text-xs text-red-400 bg-red-900/50 px-4 py-2 rounded-lg flex items-center gap-2">
                    <Icon name="triangle-exclamation" /> {message.text}
                </div>
            </div>
        )
    }

    return (
        <div className={`group flex items-end gap-2 my-4 ${isUser ? 'justify-end' : 'justify-start'}`}>
            {!isUser && <div className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center self-start"><Icon name="robot" /></div>}
            <div className="flex items-center gap-2">
                 <button onClick={handleCopy} title={copied ? "کپی شد!" : "کپی"} className={`transition-all opacity-0 group-hover:opacity-100 text-gray-400 hover:text-white ${isUser ? 'order-first' : ''}`}>
                    <Icon name={copied ? "check" : "copy"} />
                </button>
                <div className={`max-w-xl lg:max-w-3xl px-4 py-3 rounded-2xl relative ${isUser ? 'bg-blue-600 text-white rounded-br-none' : 'bg-gray-700 text-gray-200 rounded-bl-none'}`}>
                    {message.metadata?.isLoading ? (
                         <div className="flex items-center gap-2">
                            <Icon name="spinner" className="animate-spin" />
                            <span>در حال فکر کردن...</span>
                        </div>
                    ) : (
                        <>
                            {message.metadata?.image && (
                                <img src={message.metadata.image} alt="Uploaded content" className="rounded-lg mb-2 max-w-xs" />
                            )}
                            {codeMatch ? (
                                <>
                                    <p className="whitespace-pre-wrap"><HighlightedText text={message.text.substring(0, codeMatch.index)} query={searchQuery} /></p>
                                    <CodeBlock code={codeMatch[2].trim()} language={codeMatch[1]} />
                                    <p className="whitespace-pre-wrap"><HighlightedText text={message.text.substring(codeMatch.index! + codeMatch[0].length)} query={searchQuery} /></p>
                                </>
                            ) : (
                                <p className="whitespace-pre-wrap"><HighlightedText text={message.text} query={searchQuery} /></p>
                            )}

                            {message.metadata?.sources && message.metadata.sources.length > 0 && (
                                <div className="mt-3 border-t border-gray-600 pt-2">
                                    <h4 className="text-xs font-bold text-gray-400 mb-1">منابع:</h4>
                                    <div className="flex flex-wrap gap-2">
                                        {message.metadata.sources.map((source, index) => (
                                            <a key={index} href={source.uri} target="_blank" rel="noopener noreferrer" className="text-xs bg-gray-600 hover:bg-gray-500 transition-colors text-blue-300 px-2 py-1 rounded-full flex items-center gap-1">
                                                <Icon name="link" /> {source.title}
                                            </a>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
            {isUser && <div className="w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center self-start"><Icon name="user" /></div>}
        </div>
    );
};

interface ChatInputProps {
    onSend: (prompt: string, image: { data: string, type: string } | null) => void;
    isSending: boolean;
    activeBot: ChatBotProfile;
    setUseInternet: (use: boolean) => void;
}
const ChatInput: FC<ChatInputProps> = ({ onSend, isSending, activeBot, setUseInternet }) => {
    const [prompt, setPrompt] = useState('');
    const [image, setImage] = useState<{ data: string, type: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const isGemini = activeBot.model.startsWith('gemini/');

    const handleSend = () => {
        if (isSending || (!prompt.trim() && !image)) return;
        onSend(prompt.trim(), image);
        setPrompt('');
        setImage(null);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setImage({ data: reader.result as string, type: file.type });
            };
            reader.readAsDataURL(file);
        }
    };
    
     useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
        }
    }, [prompt]);

    return (
        <div className="bg-gray-800 p-4 border-t border-gray-700">
            {image && (
                <div className="relative w-24 h-24 mb-2">
                    <img src={image.data} alt="preview" className="w-full h-full object-cover rounded-lg" />
                    <button onClick={() => setImage(null)} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center"><Icon name="xmark" /></button>
                </div>
            )}
            <div className="flex items-center gap-2 bg-gray-900 rounded-xl p-2">
                <button onClick={() => fileInputRef.current?.click()} className="text-gray-400 hover:text-white p-2"><Icon name="paperclip" className="text-lg" /></button>
                <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
                <textarea
                    ref={textareaRef}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                    placeholder="پیام خود را تایپ کنید..."
                    className="flex-grow bg-transparent focus:outline-none text-gray-200 placeholder-gray-500 resize-none max-h-48"
                    rows={1}
                    disabled={isSending}
                />
                <button onClick={handleSend} disabled={isSending || (!prompt.trim() && !image)} className="gradient-bg text-white rounded-lg p-3 disabled:opacity-50 disabled:cursor-not-allowed">
                    {isSending ? <Icon name="spinner" className="animate-spin" /> : <Icon name="paper-plane" />}
                </button>
            </div>
             {isGemini && (
                <div className="flex items-center justify-end mt-2">
                    <label className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer">
                        <input type="checkbox" checked={activeBot.useInternet} onChange={(e) => setUseInternet(e.target.checked)} className="form-checkbox bg-gray-700 border-gray-600 text-blue-500 focus:ring-blue-500" />
                        جستجو در اینترنت
                    </label>
                </div>
            )}
        </div>
    );
};


interface SettingsFormProps {
    onSave: (profile: ChatBotProfile) => void;
    onClose: () => void;
    initialProfile?: ChatBotProfile;
}

const SettingsForm: FC<SettingsFormProps> = ({ onSave, onClose, initialProfile }) => {
    const [profile, setProfile] = useState<ChatBotProfile>(initialProfile || {
        ...DEFAULT_BOT_PROFILE,
        id: `bot-${Date.now()}`,
        createdAt: Date.now(),
        history: [],
    });

    const [apiStatus, setApiStatus] = useState<'idle' | 'testing' | 'success' | 'failed'>('idle');
    const [showPassword, setShowPassword] = useState(false);
    const [showApiKey, setShowApiKey] = useState(false);
    const [newWebsite, setNewWebsite] = useState('');
    const resourceFileInputRef = useRef<HTMLInputElement>(null);
    const [integrationTab, setIntegrationTab] = useState('telegram');
    const [integrationTestStatus, setIntegrationTestStatus] = useState<Record<string, 'idle' | 'testing' | 'success' | 'failed'>>({});
    const [helpModalContent, setHelpModalContent] = useState<{ title: string; content: ReactNode } | null>(null);

    const { providerId } = useMemo(() => {
        const parts = profile.model.split('/');
        return { providerId: parts[0] };
    }, [profile.model]);
    
    const providerInfo = (API_PROVIDER_CONFIG as Record<string, any>)[providerId];

    const handleSave = () => {
        onSave(profile);
        onClose();
    };
    
    const handleTestApi = async () => {
        setApiStatus('testing');
        const success = await aiService.testApiConnection(profile);
        setApiStatus(success ? 'success' : 'failed');
        setTimeout(() => setApiStatus('idle'), 3000);
    }
    
    const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setProfile({...profile, logo: reader.result as string});
            };
            reader.readAsDataURL(file);
        }
    };
    
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        const isNumber = (e.target as HTMLInputElement).type === 'number';

        if (name === 'model') {
            setApiStatus('idle');
        }

        setProfile({ ...profile, [name]: isNumber ? parseInt(value) || undefined : value });
    };
    
    const handleThemeChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setProfile({ ...profile, theme: { ...profile.theme, [name]: name === 'fontSize' ? parseInt(value) : value } });
    }
    
    const handleIntegrationChange = (service: 'telegram' | 'discord' | 'twitter' | 'website', field: string, value: string | boolean) => {
        setProfile(p => ({
            ...p,
            integrations: {
                ...p.integrations!,
                [service]: {
                    ...p.integrations![service],
                    [field]: value
                }
            }
        }));
    };
    
    const handleTestIntegration = async (service: 'telegram' | 'discord' | 'twitter' | 'website') => {
        setIntegrationTestStatus(s => ({...s, [service]: 'testing'}));
        const credentials = profile.integrations?.[service];
        const success = await aiService.testIntegrationConnection(service, credentials);
        setIntegrationTestStatus(s => ({...s, [service]: success ? 'success' : 'failed'}));
        setTimeout(() => setIntegrationTestStatus(s => ({...s, [service]: 'idle'})), 3000);
    };

    const openHelpModal = (service: 'telegram' | 'discord' | 'twitter' | 'website') => {
        const helpContent = {
            telegram: {
                title: 'راهنمای اتصال به تلگرام',
                content: (
                    <div className="space-y-2 text-sm text-gray-300">
                        <p>۱. در تلگرام، ربات <a href="https://t.me/BotFather" target="_blank" className="text-blue-400">@BotFather</a> را پیدا کرده و start/ را بزنید.</p>
                        <p>۲. دستور `newbot/` را ارسال کنید و نام و یوزرنیم ربات خود را انتخاب کنید.</p>
                        <p>۳. BotFather یک توکن API به شما می‌دهد. آن را کپی کرده و در فیلد "توکن ربات" قرار دهید.</p>
                        <p>۴. برای یافتن "آیدی کانال"، ربات <a href="https://t.me/userinfobot" target="_blank" className="text-blue-400">@userinfobot</a> را به کانال خود اضافه کرده و یک پیام در کانال ارسال کنید. ربات، آیدی کانال را به شما نمایش خواهد داد.</p>
                    </div>
                )
            },
            discord: {
                title: 'راهنمای اتصال به دیسکورد',
                content: (
                     <div className="space-y-2 text-sm text-gray-300">
                        <p>۱. به <a href="https://discord.com/developers/applications" target="_blank" className="text-blue-400">Discord Developer Portal</a> بروید و یک اپلیکیشن جدید بسازید.</p>
                        <p>۲. در تب "Bot"، یک ربات جدید ("Add Bot") ایجاد کنید. توکن ربات را از این صفحه کپی کرده و در فیلد "توکن ربات" قرار دهید.</p>
                        <p>۳. در تنظیمات سرور دیسکورد خود، "Developer Mode" را فعال کنید (Settings &gt; Advanced).</p>
                        <p>۴. روی کانال مورد نظر راست‌کلیک کرده و "Copy Channel ID" را انتخاب کنید. آیدی را در فیلد "آیدی کانال" قرار دهید.</p>
                        <p>۵. ربات خود را با استفاده از لینک OAuth2 (در Developer Portal) به سرور خود دعوت کنید.</p>
                    </div>
                )
            },
             twitter: { title: 'راهنمای اتصال به توییتر (X)', content: <p>اتصال به توییتر به دلیل محدودیت‌های جدید API پیچیده است و نیازمند دسترسی به پنل توسعه‌دهندگان توییتر و دریافت کلیدهای لازم است.</p> },
             website: { title: 'راهنمای اتصال به وب‌سایت', content: <p>برای اتصال به وب‌سایت، شما نیاز به یک API Endpoint دارید که بتواند درخواست‌های POST را دریافت کند. کلید API برای احراز هویت درخواست‌ها استفاده می‌شود.</p> }
        };
        setHelpModalContent(helpContent[service]);
    };
    
    const handleAddWebsite = () => {
        if (newWebsite.trim() && URL.canParse(newWebsite)) {
            setProfile(p => ({...p, resourceWebsites: [...(p.resourceWebsites || []), newWebsite.trim()]}));
            setNewWebsite('');
        }
    };

    const handleRemoveWebsite = (index: number) => {
        setProfile(p => ({...p, resourceWebsites: (p.resourceWebsites || []).filter((_, i) => i !== index)}));
    };
    
    const handleResourceFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files) return;

        const filePromises = Array.from(files).map(file => {
            return new Promise<{ name: string; content: string; type: string }>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (event) => {
                    resolve({
                        name: file.name,
                        content: event.target?.result as string,
                        type: file.type
                    });
                };
                reader.onerror = (error) => reject(error);
                reader.readAsText(file);
            });
        });

        try {
            const newFiles = await Promise.all(filePromises);
            setProfile(p => ({
                ...p,
                resourceFiles: [...(p.resourceFiles || []), ...newFiles]
            }));
        } catch (error) {
            logger.error("Error reading resource files", error);
            alert("خطا در خواندن فایل. لطفاً مطمئن شوید فایل‌ها متنی هستند.");
        }
    };

    const handleRemoveFile = (index: number) => {
        setProfile(p => ({...p, resourceFiles: (p.resourceFiles || []).filter((_, i) => i !== index)}));
    };

    const renderIntegrationTestButton = (service: 'telegram' | 'discord' | 'twitter' | 'website') => {
        const status = integrationTestStatus[service] || 'idle';
        return (
             <button onClick={() => handleTestIntegration(service)} disabled={status === 'testing'} className="text-sm bg-gray-700 hover:bg-gray-600 text-white py-2 px-4 rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                {status === 'testing' && <Icon name="spinner" className="animate-spin" />}
                {status === 'idle' && 'تست اتصال'}
                {status === 'success' && <><Icon name="check-circle" className="text-green-400" /> اتصال موفق</>}
                {status === 'failed' && <><Icon name="exclamation-circle" className="text-red-400" /> اتصال ناموفق</>}
            </button>
        );
    };

    const integrationTabs = [
        { id: 'telegram', name: 'تلگرام', icon: 'telegram' },
        { id: 'discord', name: 'دیسکورد', icon: 'discord' },
        { id: 'twitter', name: 'توییتر', icon: 'twitter' },
        { id: 'website', name: 'وب‌سایت', icon: 'globe' }
    ];

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="col-span-1 flex flex-col items-center">
                   <label htmlFor="logoUpload" className="cursor-pointer group relative">
                    {profile.logo === 'default' || !profile.logo.startsWith('data:image') ?
                        <div className={`w-32 h-32 rounded-full ${BOT_COLORS[profile.color]?.bg || 'bg-gray-600'} flex items-center justify-center text-5xl text-white`}>
                           <Icon name="robot" />
                        </div> :
                        <img src={profile.logo} alt="Logo" className="w-32 h-32 rounded-full object-cover" />
                    }
                    <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Icon name="camera" className="text-white text-2xl" />
                    </div>
                    </label>
                    <input id="logoUpload" type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                    <span className="text-xs text-gray-400 mt-2">برای تغییر کلیک کنید</span>
                </div>
                <div className="col-span-2 space-y-4">
                     <input type="text" placeholder="نام چت‌بات" name="name" value={profile.name} onChange={handleInputChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none" />
                    <textarea placeholder="دستورالعمل سیستمی (شخصیت)" name="systemInstruction" value={profile.systemInstruction} onChange={handleInputChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 h-24 resize-none focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none"></textarea>
                </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-gray-400 block mb-2">رنگ تگ</label>
                  <div className="flex flex-wrap gap-2">
                    {Object.keys(BOT_COLORS).map(color => (
                      <button key={color} onClick={() => setProfile({...profile, color})} className={`w-8 h-8 rounded-full ${BOT_COLORS[color].bg} ${profile.color === color ? 'ring-2 ring-offset-2 ring-offset-gray-800 ring-white' : ''}`}></button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-400 block mb-2">مدل هوش مصنوعی</label>
                  <select name="model" value={profile.model} onChange={handleInputChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none">
                      {MODEL_OPTIONS.map(group => (
                        <optgroup key={group.provider} label={group.provider}>
                          {group.models.map(opt => <option key={opt.value} value={opt.value}>{opt.name}</option>)}
                        </optgroup>
                      ))}
                  </select>
                </div>
            </div>

            <fieldset className="border border-gray-700 rounded-lg p-4">
                <legend className="px-2 text-gray-400 text-sm">اتصالات (Integrations)</legend>
                <div className="flex border-b border-gray-600 mb-4">
                    {integrationTabs.map(tab => (
                        <button key={tab.id} onClick={() => setIntegrationTab(tab.id)} className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${integrationTab === tab.id ? 'border-b-2 border-[var(--primary-color)] text-white' : 'text-gray-400 hover:text-white'}`}>
                            {/* The brand icons are not in font-awesome free, so using generic ones */}
                            <Icon name={tab.id === 'twitter' ? 'hashtag' : tab.icon} /> 
                            {tab.name}
                        </button>
                    ))}
                </div>
                <div className="space-y-4">
                    {/* Telegram */}
                    {integrationTab === 'telegram' && (
                        <div className="space-y-4">
                            <div className="flex justify-between items-center">
                                <label className="flex items-center gap-2 text-sm font-medium text-gray-300 cursor-pointer">
                                    <input type="checkbox" checked={profile.integrations?.telegram.enabled} onChange={e => handleIntegrationChange('telegram', 'enabled', e.target.checked)} className="form-checkbox bg-gray-700 border-gray-600 text-blue-500 focus:ring-blue-500" />
                                    فعال‌سازی اتصال تلگرام
                                </label>
                                <button onClick={() => openHelpModal('telegram')} className="text-gray-400 hover:text-white"><Icon name="circle-question"/></button>
                            </div>
                            <input type="text" placeholder="توکن ربات" value={profile.integrations?.telegram.token} onChange={e => handleIntegrationChange('telegram', 'token', e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)]" />
                            <input type="text" placeholder="آیدی کانال / چت" value={profile.integrations?.telegram.chatId} onChange={e => handleIntegrationChange('telegram', 'chatId', e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)]" />
                            <textarea placeholder="سفارشی‌سازی رفتار ربات در تلگرام (اختیاری)" value={profile.integrations?.telegram.systemInstruction} onChange={e => handleIntegrationChange('telegram', 'systemInstruction', e.target.value)} className="w-full h-20 bg-gray-700 border border-gray-600 rounded-lg p-2 resize-none focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)]" />
                            {renderIntegrationTestButton('telegram')}
                        </div>
                    )}
                    {/* Discord */}
                     {integrationTab === 'discord' && (
                        <div className="space-y-4">
                             <div className="flex justify-between items-center">
                                <label className="flex items-center gap-2 text-sm font-medium text-gray-300 cursor-pointer">
                                    <input type="checkbox" checked={profile.integrations?.discord.enabled} onChange={e => handleIntegrationChange('discord', 'enabled', e.target.checked)} className="form-checkbox bg-gray-700 border-gray-600 text-blue-500 focus:ring-blue-500" />
                                    فعال‌سازی اتصال دیسکورد
                                </label>
                                <button onClick={() => openHelpModal('discord')} className="text-gray-400 hover:text-white"><Icon name="circle-question"/></button>
                            </div>
                            <input type="text" placeholder="توکن ربات" value={profile.integrations?.discord.token} onChange={e => handleIntegrationChange('discord', 'token', e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)]" />
                            <input type="text" placeholder="آیدی کانال" value={profile.integrations?.discord.channelId} onChange={e => handleIntegrationChange('discord', 'channelId', e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)]" />
                            <textarea placeholder="سفارشی‌سازی رفتار ربات در دیسکورد (اختیاری)" value={profile.integrations?.discord.systemInstruction} onChange={e => handleIntegrationChange('discord', 'systemInstruction', e.target.value)} className="w-full h-20 bg-gray-700 border border-gray-600 rounded-lg p-2 resize-none focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)]" />
                             {renderIntegrationTestButton('discord')}
                        </div>
                    )}
                    {/* Twitter and Website would follow a similar pattern */}
                </div>
            </fieldset>

             <fieldset className="border border-gray-700 rounded-lg p-4 space-y-4">
                <legend className="px-2 text-gray-400 text-sm">منابع دانش</legend>
                 <div>
                     <label className="text-sm font-medium text-gray-400 block mb-1">وب‌سایت‌ها</label>
                     <p className="text-xs text-gray-500 mb-2">وب‌سایت‌هایی که ربات باید از آن‌ها به عنوان منبع دانش استفاده کند.</p>
                     <div className="flex gap-2">
                         <input type="url" placeholder="https://example.com" value={newWebsite} onChange={e => setNewWebsite(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAddWebsite()} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none" />
                         <button type="button" onClick={handleAddWebsite} className="bg-blue-600 text-white px-4 rounded-lg hover:bg-blue-700">افزودن</button>
                     </div>
                     <div className="flex flex-wrap gap-2 mt-2">
                         {(profile.resourceWebsites || []).map((site, index) => (
                             <div key={index} className="flex items-center gap-2 bg-gray-600 text-xs rounded-full px-3 py-1">
                                 <span>{site}</span>
                                 <button onClick={() => handleRemoveWebsite(index)} className="text-gray-400 hover:text-white"><Icon name="xmark" /></button>
                             </div>
                         ))}
                     </div>
                 </div>
                 <div>
                    <label className="text-sm font-medium text-gray-400 block mb-1">فایل‌ها</label>
                    <p className="text-xs text-gray-500 mb-2">فایل‌های متنی (.txt, .md, .json) را برای افزودن به دانش ربات آپلود کنید.</p>
                    <input type="file" multiple ref={resourceFileInputRef} onChange={handleResourceFileUpload} className="hidden" accept=".txt,.md,.json,.js,.py,.html,.css,.csv" />
                    <button type="button" onClick={() => resourceFileInputRef.current?.click()} className="w-full text-sm border-2 border-dashed border-gray-600 hover:border-gray-500 text-gray-400 py-4 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors">
                        <Icon name="upload" /> برای آپلود کلیک کنید
                    </button>
                     <div className="flex flex-wrap gap-2 mt-2">
                         {(profile.resourceFiles || []).map((file, index) => (
                             <div key={index} className="flex items-center gap-2 bg-gray-600 text-xs rounded-full px-3 py-1">
                                 <Icon name="file-lines" />
                                 <span>{file.name}</span>
                                 <button onClick={() => handleRemoveFile(index)} className="text-gray-400 hover:text-white"><Icon name="xmark" /></button>
                             </div>
                         ))}
                     </div>
                 </div>
            </fieldset>

            <fieldset className="border border-gray-700 rounded-lg p-4 space-y-4">
                <legend className="px-2 text-gray-400 text-sm">تنظیمات پیشرفته</legend>
                
                <div className="relative">
                    <label className="text-sm font-medium text-gray-400 block mb-1">کلید API</label>
                    <input type={showApiKey ? 'text' : 'password'} placeholder={providerId === 'gemini' ? 'کلید Gemini (خالی = استفاده از کلید سراسری)' : `کلید API برای ${providerInfo?.name || providerId}`} name="apiKey" value={profile.apiKey || ''} onChange={handleInputChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 pr-10 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none" />
                    <button type="button" onClick={() => setShowApiKey(!showApiKey)} className="absolute left-3 top-9 text-gray-400 hover:text-white"><Icon name={showApiKey ? 'eye-slash' : 'eye'} /></button>
                </div>
                
                 {providerInfo?.docs && (
                    <a href={providerInfo.docs} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-400 hover:underline inline-block mt-1">
                        چگونه کلید API برای {providerInfo.name} دریافت کنم؟ <Icon name="arrow-up-right-from-square" className="text-xs"/>
                    </a>
                )}


                <div className="relative">
                    <label className="text-sm font-medium text-gray-400 block mb-1">رمز عبور (اختیاری)</label>
                    <input type={showPassword ? 'text' : 'password'} placeholder="برای محافظت از این بات رمز تعیین کنید" name="password" value={profile.password || ''} onChange={handleInputChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 pr-10 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none" />
                     <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute left-3 top-9 text-gray-400 hover:text-white"><Icon name={showPassword ? 'eye-slash' : 'eye'} /></button>
                </div>

                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="text-sm font-medium text-gray-400 block mb-1">وبسایت (اختیاری)</label>
                        <input type="url" placeholder="https://example.com" name="website" value={profile.website || ''} onChange={handleInputChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none" />
                    </div>
                     <div>
                        <label className="text-sm font-medium text-gray-400 block mb-1">حداکثر توکن خروجی (۰ = پیش‌فرض)</label>
                        <input type="number" placeholder="پیش‌فرض مدل" name="maxOutputTokens" value={profile.maxOutputTokens || ''} onChange={handleInputChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none" />
                    </div>
                </div>
                 <button onClick={handleTestApi} disabled={!profile.apiKey || apiStatus === 'testing'} className="text-sm bg-gray-700 hover:bg-gray-600 text-white py-2 px-4 rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                    {apiStatus === 'testing' && <Icon name="spinner" className="animate-spin" />}
                    {apiStatus === 'idle' && 'تست اتصال API'}
                    {apiStatus === 'success' && <><Icon name="check-circle" className="text-green-400" /> اتصال موفق</>}
                    {apiStatus === 'failed' && <><Icon name="exclamation-circle" className="text-red-400" /> اتصال ناموفق</>}
                </button>
            </fieldset>

             <fieldset className="border border-gray-700 rounded-lg p-4 space-y-4">
                <legend className="px-2 text-gray-400 text-sm">تنظیمات ظاهری</legend>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-gray-400 block mb-1">فونت</label>
                      <select name="font" value={profile.theme.font} onChange={handleThemeChange} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none">
                          {FONT_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.name}</option>)}
                      </select>
                    </div>
                    <div>
                        <label htmlFor="fontSize" className="text-sm font-medium text-gray-400 block mb-1">اندازه فونت: {profile.theme.fontSize}px</label>
                        <input id="fontSize" type="range" min="12" max="20" name="fontSize" value={profile.theme.fontSize} onChange={handleThemeChange} className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer" />
                    </div>
                 </div>
            </fieldset>
            
            <div className="flex justify-end gap-4 pt-4 border-t border-gray-700">
                <button type="button" onClick={onClose} className="bg-gray-600 hover:bg-gray-500 text-white py-2 px-6 rounded-lg transition-colors">لغو</button>
                <button type="button" onClick={handleSave} className="gradient-bg text-white py-2 px-6 rounded-lg transition-transform hover:scale-105">ذخیره</button>
            </div>
            
             <Modal isOpen={!!helpModalContent} onClose={() => setHelpModalContent(null)} title={helpModalContent?.title || ''}>
                {helpModalContent?.content}
            </Modal>
        </div>
    );
};

// --- Main App Component ---

const App: FC = () => {
    const [bots, setBots] = usePersistentState<ChatBotProfile[]>('chat-bots', []);
    const [activeBotId, setActiveBotId] = usePersistentState<string | null>('active-bot-id', null);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [editingProfile, setEditingProfile] = useState<ChatBotProfile | undefined>(undefined);
    const [isSending, setIsSending] = useState(false);
    const [sidebarVisible, setSidebarVisible] = useState(true);
    const [botSearchQuery, setBotSearchQuery] = useState("");
    const [chatSearchQuery, setChatSearchQuery] = useState("");
    
    // Password Modal State
    const [passwordProtectedBot, setPasswordProtectedBot] = useState<ChatBotProfile | null>(null);
    const [passwordInput, setPasswordInput] = useState('');
    const [passwordError, setPasswordError] = useState('');

    const activeBot = bots.find(b => b.id === activeBotId);
    const chatEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [activeBot?.history.length]);

    useEffect(() => {
        // Apply theme from active bot
        const theme = activeBot?.theme || DEFAULT_BOT_PROFILE.theme;
        document.documentElement.style.setProperty('--primary-color', theme.primaryColor);
        document.body.style.fontFamily = `var(--font-family, ${theme.font})`;
        document.body.style.fontSize = `${theme.fontSize}px`;
    }, [activeBot]);

    const handleSaveBot = (profile: ChatBotProfile) => {
        setBots(prev => {
            const index = prev.findIndex(b => b.id === profile.id);
            if (index > -1) {
                const newBots = [...prev];
                newBots[index] = profile;
                return newBots;
            }
            return [...prev, profile];
        });
        if (!activeBotId || editingProfile?.id === profile.id) {
            setActiveBotId(profile.id);
        }
        setIsSettingsOpen(false);
    };

    const handleDeleteBot = (botId: string) => {
        if (window.confirm("آیا از حذف این چت‌بات مطمئن هستید؟")) {
            setBots(bots.filter(b => b.id !== botId));
            if (activeBotId === botId) {
                setActiveBotId(bots.length > 1 ? bots.filter(b => b.id !== botId)[0].id : null);
            }
        }
    };
    
    const handleBotSelect = (bot: ChatBotProfile) => {
        if (bot.password) {
            setPasswordProtectedBot(bot);
        } else {
            setActiveBotId(bot.id);
            setChatSearchQuery('');
        }
    };

    const handlePasswordSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (passwordInput === passwordProtectedBot?.password) {
            setActiveBotId(passwordProtectedBot.id);
            setChatSearchQuery('');
            setPasswordProtectedBot(null);
            setPasswordInput('');
            setPasswordError('');
        } else {
            setPasswordError('رمز عبور اشتباه است.');
        }
    };

    const openCreateModal = () => {
        setEditingProfile(undefined);
        setIsSettingsOpen(true);
    };

    const openEditModal = (bot: ChatBotProfile) => {
        setEditingProfile(bot);
        setIsSettingsOpen(true);
    };
    
    const setBotHistory = (botId: string, history: ChatHistory | ((prevHistory: ChatHistory) => ChatHistory)) => {
        setBots(prevBots => prevBots.map(b => {
            if (b.id !== botId) {
                return b;
            }
            const newHistory = typeof history === 'function' ? history(b.history) : history;
            return { ...b, history: newHistory };
        }));
    };

    const setBotInternetToggle = (botId: string, useInternet: boolean) => {
        setBots(prevBots => prevBots.map(b => 
            b.id === botId ? { ...b, useInternet } : b
        ));
    };

    const handleSendMessage = useCallback(async (prompt: string, image: { data: string; type: string } | null) => {
        if (!activeBot) return;

        setIsSending(true);

        const imagePart = image ? {
            inlineData: {
                mimeType: image.type,
                data: image.data.split(',')[1],
            }
        } : null;

        const userMessage: ChatMessage = {
            id: `msg-${Date.now()}`,
            sender: MessageSender.USER,
            text: prompt,
            timestamp: Date.now(),
            metadata: image ? { image: image.data } : undefined,
        };

        const loadingMessage: ChatMessage = {
            id: `msg-${Date.now() + 1}`,
            sender: MessageSender.BOT,
            text: '',
            timestamp: Date.now() + 1,
            metadata: { isLoading: true },
        };
        
        const currentHistory = [...activeBot.history, userMessage];
        setBotHistory(activeBot.id, [...currentHistory, loadingMessage]);

        let streamedText = "";
        
        await aiService.getResponseStream(
            activeBot,
            activeBot.history,
            prompt,
            imagePart,
            (chunk) => {
                streamedText += chunk;
                const updatedLoadingMessage = { ...loadingMessage, text: streamedText, metadata: { isLoading: false } };
                setBotHistory(activeBot.id, (prevHistory) => 
                    prevHistory.map(msg => msg.id === loadingMessage.id ? updatedLoadingMessage : msg)
                );
            },
            (fullText, sources) => {
                const finalMessage: ChatMessage = {
                    id: loadingMessage.id,
                    sender: MessageSender.BOT,
                    text: fullText,
                    timestamp: Date.now(),
                    metadata: { sources },
                };
                 setBotHistory(activeBot.id, (prevHistory) => 
                    prevHistory.map(msg => msg.id === loadingMessage.id ? finalMessage : msg)
                );
                setIsSending(false);
            },
            (error) => {
                 const errorMessage: ChatMessage = {
                    id: loadingMessage.id,
                    sender: MessageSender.SYSTEM,
                    text: error,
                    timestamp: Date.now(),
                };
                 setBotHistory(activeBot.id, (prevHistory) => 
                    prevHistory.map(msg => msg.id === loadingMessage.id ? errorMessage : msg)
                );
                setIsSending(false);
            }
        );
    }, [activeBot, setBots]);
    
    const filteredBots = useMemo(() => 
        bots.filter(bot => bot.name.toLowerCase().includes(botSearchQuery.toLowerCase())),
    [bots, botSearchQuery]);
    
    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        const sourceId = e.dataTransfer.getData('bot-id');
        const targetElement = (e.target as HTMLElement).closest('[data-bot-id]');
        const targetId = targetElement?.getAttribute('data-bot-id');
        
        if (!sourceId || !targetId || sourceId === targetId) return;

        const sourceIndex = bots.findIndex(b => b.id === sourceId);
        const targetIndex = bots.findIndex(b => b.id === targetId);

        if (sourceIndex === -1 || targetIndex === -1) return;

        const reorderedBots = [...bots];
        const [removed] = reorderedBots.splice(sourceIndex, 1);
        reorderedBots.splice(targetIndex, 0, removed);
        setBots(reorderedBots);
    };

    const downloadFile = (content: string, fileName: string, contentType: string) => {
        const a = document.createElement("a");
        const file = new Blob([content], { type: contentType });
        a.href = URL.createObjectURL(file);
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
    };

    const handleExport = (format: 'json' | 'txt') => {
        if (!activeBot) return;
        const timestamp = new Date().toISOString().replace(/:/g, '-');
        if (format === 'json') {
            const jsonContent = JSON.stringify(activeBot, null, 2);
            downloadFile(jsonContent, `bot_${activeBot.name}_${timestamp}.json`, 'application/json');
        } else {
            const txtContent = activeBot.history
                .map(msg => `[${new Date(msg.timestamp).toLocaleString()}] ${msg.sender}:\n${msg.text}`)
                .join('\n\n');
            downloadFile(txtContent, `chat_${activeBot.name}_${timestamp}.txt`, 'text/plain');
        }
    };
    
    const handleClearHistory = () => {
        if (activeBot && window.confirm(`آیا از پاک کردن تاریخچه چت برای "${activeBot.name}" مطمئن هستید؟ این عمل غیرقابل بازگشت است.`)) {
            setBotHistory(activeBot.id, []);
        }
    };
    
    const filteredHistory = useMemo(() => {
        if (!activeBot || !chatSearchQuery) return activeBot?.history || [];
        return activeBot.history.filter(msg => msg.text.toLowerCase().includes(chatSearchQuery.toLowerCase()));
    }, [activeBot, chatSearchQuery]);

    return (
        <div className="flex h-screen w-screen bg-gray-900 text-gray-200" style={{ fontFamily: 'var(--font-family)', fontSize: 'var(--font-size)' }}>
             <div className={`bg-gray-800 transition-all duration-300 ease-in-out ${sidebarVisible ? 'w-80' : 'w-0'} overflow-hidden`}>
                <div className="p-4 flex flex-col h-full">
                    <div className="flex justify-between items-center mb-4">
                        <h1 className="text-xl font-bold gradient-text">چت‌بات‌ها</h1>
                        <button onClick={openCreateModal} className="text-gray-400 hover:text-white"><Icon name="plus" /></button>
                    </div>
                    <div className="relative mb-4">
                        <input type="search" placeholder="جستجوی چت‌بات..." value={botSearchQuery} onChange={e => setBotSearchQuery(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 pr-8 focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)]" />
                        <Icon name="magnifying-glass" className="absolute top-1/2 right-3 -translate-y-1/2 text-gray-400" />
                    </div>
                    <div className="flex-grow overflow-y-auto -mr-2 pr-2" onDragOver={e => e.preventDefault()}>
                        {filteredBots.length === 0 ? (
                           <div className="text-center text-gray-500 mt-10">
                             <Icon name="comment-slash" className="text-4xl mb-2"/>
                             <p>{bots.length > 0 ? 'نتیجه‌ای یافت نشد.' : 'هیچ چت‌باتی یافت نشد.'}</p>
                             <button onClick={openCreateModal} className="mt-4 text-sm gradient-bg text-white py-2 px-4 rounded-lg">یک چت‌بات جدید بسازید</button>
                           </div> 
                        ) : filteredBots.map(bot => (
                            <div key={bot.id} data-bot-id={bot.id} onClick={() => handleBotSelect(bot)} onDrop={handleDrop} draggable onDragStart={e => e.dataTransfer.setData('bot-id', bot.id)} className={`group/item flex items-center gap-3 p-3 rounded-lg cursor-pointer mb-2 transition-colors ${activeBotId === bot.id ? 'bg-gray-700' : 'hover:bg-gray-700/50'}`}>
                                <div className="flex-shrink-0 flex items-center justify-center relative">
                                    {bot.password && <Icon name="lock" className="text-yellow-400 text-xs absolute -right-1 -top-1" />}
                                    <div className={`w-10 h-10 rounded-full ${BOT_COLORS[bot.color].bg} flex items-center justify-center`}>
                                        {bot.logo === 'default' || !bot.logo.startsWith('data:image') ? <Icon name="robot" /> : <img src={bot.logo} className="w-full h-full object-cover rounded-full" alt="logo"/>}
                                    </div>
                                </div>
                                <div className="flex-grow overflow-hidden">
                                    <h3 className="font-semibold text-white truncate">{bot.name}</h3>
                                    <p className="text-xs text-gray-400 truncate">{bot.description}</p>
                                </div>
                                <div className="flex gap-2 text-gray-400 opacity-0 group-hover/item:opacity-100 transition-opacity">
                                    <button onClick={(e) => { e.stopPropagation(); openEditModal(bot); }} className="hover:text-white"><Icon name="pen" /></button>
                                    <button onClick={(e) => { e.stopPropagation(); handleDeleteBot(bot.id); }} className="hover:text-red-500"><Icon name="trash" /></button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <main className="flex-1 flex flex-col bg-gray-800/50 relative">
                <button onClick={() => setSidebarVisible(!sidebarVisible)} className="absolute top-1/2 -right-4 z-10 bg-gray-700 hover:bg-gray-600 w-8 h-16 rounded-r-lg flex items-center justify-center">
                    <Icon name={sidebarVisible ? 'chevron-right' : 'chevron-left'} />
                </button>
                {activeBot ? (
                     <div className="flex flex-col h-full">
                        <header className="p-4 border-b border-gray-700 flex items-center justify-between bg-gray-800">
                           <div className="flex items-center gap-3 overflow-hidden">
                                <div className={`w-10 h-10 rounded-full ${BOT_COLORS[activeBot.color].bg} flex-shrink-0 flex items-center justify-center`}>
                                   {activeBot.logo === 'default' || !activeBot.logo.startsWith('data:image') ? <Icon name="robot" /> : <img src={activeBot.logo} className="w-full h-full object-cover rounded-full" alt="logo"/>}
                                </div>
                                <div className='overflow-hidden'>
                                    <h2 className="font-bold text-lg text-white truncate">{activeBot.name}</h2>
                                    <p className="text-xs text-gray-400">آنلاین</p>
                                </div>
                           </div>
                            <div className="flex items-center gap-4 flex-shrink-0">
                               <div className="relative">
                                  <input type="search" placeholder="جستجو در چت..." value={chatSearchQuery} onChange={e => setChatSearchQuery(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-lg py-1 px-2 pr-8 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--primary-color)]" />
                                  <Icon name="magnifying-glass" className="absolute top-1/2 right-3 -translate-y-1/2 text-gray-400" />
                                </div>
                                <div className="relative group">
                                     <button className="text-gray-400 hover:text-white"><Icon name="ellipsis-vertical" className="text-xl" /></button>
                                     <div className="absolute top-full right-0 mt-2 w-56 bg-gray-700 rounded-lg shadow-lg z-20 hidden group-hover:block">
                                        <button onClick={() => handleExport('txt')} className="flex items-center gap-2 w-full text-right px-4 py-2 text-sm text-gray-200 hover:bg-gray-600 rounded-t-lg"><Icon name="file-lines"/> اکسپورت تاریخچه (TXT)</button>
                                        <button onClick={() => handleExport('json')} className="flex items-center gap-2 w-full text-right px-4 py-2 text-sm text-gray-200 hover:bg-gray-600"><Icon name="file-code"/> اکسپورت کامل بات (JSON)</button>
                                        <button onClick={handleClearHistory} className="flex items-center gap-2 w-full text-right px-4 py-2 text-sm text-red-400 hover:bg-red-900/50 rounded-b-lg"><Icon name="eraser"/> پاک کردن تاریخچه</button>
                                     </div>
                                </div>
                               <button onClick={() => openEditModal(activeBot)} className="text-gray-400 hover:text-white"><Icon name="gear" className="text-xl" /></button>
                           </div>
                        </header>

                        <div className="flex-1 overflow-y-auto p-4">
                            {filteredHistory.length > 0 
                                ? filteredHistory.map(msg => <MessageBubble key={msg.id} message={msg} searchQuery={chatSearchQuery}/>)
                                : <div className="text-center text-gray-500 mt-10">
                                    <Icon name="comments" className="text-4xl mb-2"/>
                                    <p>{chatSearchQuery ? 'هیچ پیامی با عبارت مورد نظر یافت نشد.' : 'هنوز پیامی وجود ندارد. مکالمه را شروع کنید!'}</p>
                                  </div>
                            }
                            <div ref={chatEndRef} />
                        </div>
                        
                        <ChatInput onSend={handleSendMessage} isSending={isSending} activeBot={activeBot} setUseInternet={(use) => setBotInternetToggle(activeBot.id, use)} />
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center h-full text-center p-8">
                        <h1 className="text-5xl font-bold mb-4 gradient-text">به پلتفرم چت‌بات خوش آمدید</h1>
                        <p className="text-gray-400 max-w-md">یک چت‌بات را از لیست انتخاب کنید یا یک چت‌بات جدید برای شروع مکالمه ایجاد کنید.</p>
                        <button onClick={openCreateModal} className="mt-8 gradient-bg text-white font-bold py-3 px-8 rounded-full transition-transform hover:scale-105">
                           <Icon name="plus" className="mr-2" /> ساخت چت‌بات جدید
                        </button>
                    </div>
                )}
            </main>
            
            <Modal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} title={editingProfile ? 'ویرایش چت‌بات' : 'ساخت چت‌بات جدید'}>
                <SettingsForm onSave={handleSaveBot} onClose={() => setIsSettingsOpen(false)} initialProfile={editingProfile} />
            </Modal>

            <Modal isOpen={!!passwordProtectedBot} onClose={() => { setPasswordProtectedBot(null); setPasswordError(''); setPasswordInput(''); }} title={`ورود به ${passwordProtectedBot?.name || ''}`}>
                <form onSubmit={handlePasswordSubmit} className="space-y-4">
                    <p className="text-gray-400">این چت‌بات با رمز عبور محافظت می‌شود. لطفاً رمز را وارد کنید.</p>
                    <input 
                        type="password"
                        value={passwordInput}
                        onChange={e => { setPasswordInput(e.target.value); setPasswordError(''); }}
                        className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2 focus:ring-2 focus:ring-[var(--primary-color)] focus:outline-none"
                        autoFocus
                    />
                    {passwordError && <p className="text-red-400 text-sm">{passwordError}</p>}
                     <div className="flex justify-end gap-4 pt-4">
                        <button type="button" onClick={() => { setPasswordProtectedBot(null); setPasswordError(''); setPasswordInput(''); }} className="bg-gray-600 hover:bg-gray-500 text-white py-2 px-6 rounded-lg transition-colors">لغو</button>
                        <button type="submit" className="gradient-bg text-white py-2 px-6 rounded-lg transition-transform hover:scale-105">ورود</button>
                    </div>
                </form>
            </Modal>

        </div>
    );
};

export default App;
