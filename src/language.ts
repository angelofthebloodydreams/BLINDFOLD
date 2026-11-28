import english from './locales/en.json';
const messages:Record<string,string>=english;
export function language(){return localStorage.getItem('blindfold.language')==='en'?'en':'ru'}
document.documentElement.lang=language();
export function tr(text:string){const key=text.trim();return language()==='en'&&messages[key]?text.replace(key,messages[key]):text}
export function setLanguage(value:string){localStorage.setItem('blindfold.language',value);document.documentElement.lang=value;window.dispatchEvent(new Event('language-change'))}

export function errorText(text:string){if(language()==='ru')return text;const prefix=text.startsWith('Error: ')?'Error: ':'';const value=text.slice(prefix.length);const key=Object.keys(messages).find(k=>value===k||value.startsWith(k+':')||value.startsWith(k+' '));return prefix+(key?messages[key]+value.slice(key.length):value)}
