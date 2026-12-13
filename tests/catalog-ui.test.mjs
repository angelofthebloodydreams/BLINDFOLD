import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

test('advanced search translates both field labels and active filter actions',async t=>{
  const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,ws:false,watch:null}});
  t.after(()=>vite.close());
  let language='en';
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const doc=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>{
    for(const [key,descriptor] of [['localStorage',storage],['document',doc]]) {
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>language}});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{}}});
  const {SearchFilters}=await vite.ssrLoadModule('/src/SearchFilters.tsx');
  const render=()=>renderToStaticMarkup(createElement(SearchFilters,{
    filters:{artist:'Eno',album:'Music',genre:'Ambient',format:'wav'},total:1,sort:'title',descending:false,
  }));
  const english=render();
  assert.doesNotMatch(english,/[а-яё]/iu);
  for(const field of ['Artist','Album','Genre','Format']){
    assert.ok(english.includes('<label>'+field+'<'));
    assert.ok(english.includes('Remove filter: '+field));
  }
  language='ru';
  for(const field of ['Исполнитель','Альбом','Жанр','Формат'])assert.ok(render().includes('Убрать фильтр: '+field));
});
