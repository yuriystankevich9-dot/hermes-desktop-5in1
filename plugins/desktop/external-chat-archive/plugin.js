import { host } from '@hermes/plugin-sdk'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'external-chat-archive'
const PAGE = '/external-chat-archive'
const title = 'Архив чатов'
const sources = [['grok','Grok Build'],['chatgpt','ChatGPT'],['claude','Claude']]
const scroll = 'min-h-0 flex-1 overflow-auto'
const button = 'rounded px-2 py-1 text-left hover:bg-(--chrome-action-hover)'
const muted = 'text-(--ui-text-tertiary)'

export default {
  id: ID, name: title,
  register(ctx) {
    let selected = null
    const listeners = new Set()
    const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn) }
    const selectedNow = () => selected
    const select = row => {
      selected = row.id
      for (const fn of listeners) fn()
      const target = row.hermes_id
      host.navigate(typeof target === 'string' && /^\d{8}_\d{6}_[0-9a-f]{6}$/.test(target) ? `/${encodeURIComponent(target)}` : PAGE)
    }
    const readJSON = async name => {
      const res = await ctx.files.readText('data', name)
      if (!res.ok) throw new Error(res.message ?? res.code ?? 'read failed')
      return JSON.parse(res.text)
    }
    function ArchivePane() {
      const [rows, setRows] = useState(null)
      const [refresh, setRefresh] = useState(0)
      const [source, setSource] = useState('')
      const [filter, setFilter] = useState('')
      const id = useSyncExternalStore(subscribe, selectedNow)
      useEffect(() => {
        let active = true
        Promise.allSettled(sources.map(([k]) => readJSON(`${k}-index.json`))).then(results => {
          if (active) setRows(results.flatMap(r => r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []).sort((a,b) => String(b.date).localeCompare(String(a.date))))
        })
        return () => { active = false }
      }, [refresh])
      const q = filter.trim().toLocaleLowerCase()
      const visible = rows?.filter(r => (!source || r.source === source) && (!q || r.title.toLocaleLowerCase().includes(q)))
      return jsxs('section',{className:'flex h-full flex-col gap-2 p-2 text-sm',children:[
        jsxs('div',{className:'flex items-center justify-between',children:[jsx('strong',{children:title}),jsx('button',{className:button,onClick:()=>setRefresh(v=>v+1),title:'Перечитать архив',children:'↻'})]}),
        jsx('select',{className:'w-full rounded border border-(--ui-border) bg-transparent px-2 py-1','aria-label':'Источник',value:source,onChange:e=>setSource(e.target.value),children:[jsx('option',{value:'',children:'Все источники'},'all'),...sources.map(([key,label])=>jsx('option',{value:label,children:label},key))]}),
        jsx('input',{className:'w-full rounded border border-(--ui-border) bg-transparent px-2 py-1',placeholder:'Поиск по названию','aria-label':'Поиск по названию',value:filter,onChange:e=>setFilter(e.target.value)}),
        jsx('div',{className:muted,children:rows ? `${visible.length} из ${rows.length} чатов` : 'Чтение архива…'}),
        jsx('div',{className:`${scroll} flex flex-col gap-0.5`,children:visible?.length ? visible.map(r=>jsxs('button',{type:'button','aria-current':id===r.id,className:`${button} w-full`,onClick:()=>select(r),children:[jsx('div',{className:'truncate',title:r.title,children:r.title}),jsx('div',{className:`truncate text-xs ${muted}`,children:`${r.source} · ${String(r.date).slice(0,10)} · ${r.count} сообщ.`})]},r.id)) : rows ? jsx('p',{className:muted,children:'Нет чатов для этого фильтра.'}) : null})
      ]})
    }
    function Reader() {
      const id = useSyncExternalStore(subscribe, selectedNow)
      const [result, setResult] = useState(null)
      useEffect(() => {
        if (!id || !/^(grok|chatgpt|claude)-[0-9a-f]{24}$/.test(id)) return
        let active = true
        readJSON(`${id}.json`).then(chat=>{if(active)setResult({id,chat})},()=>{if(active)setResult({id,error:true})})
        return () => { active = false }
      }, [id])
      const chat = result?.id === id && result.chat
      return jsx('main',{className:'h-full overflow-auto p-5',children:!id ? 'Выбери беседу в панели «Архив чатов» слева.' : chat ? jsxs('article',{className:'flex flex-col gap-4',children:[
        jsxs('header',{children:[jsx('h1',{className:'text-lg font-semibold',children:chat.title}),jsx('p',{className:`text-sm ${muted}`,children:`${chat.source} · ${String(chat.date).slice(0,10)} · Только чтение`})]}),
        ...chat.messages.map((m,i)=>jsxs('section',{className:'rounded border border-(--ui-border) p-3',children:[jsx('h2',{className:'mb-1 text-sm font-medium',children:m.role==='user'?'Ты':chat.source}),jsx('div',{className:'whitespace-pre-wrap break-words text-sm',children:m.text})]},i))
      ]}) : result?.id === id && result.error ? 'Не удалось прочитать беседу.' : 'Чтение беседы…'})
    }
    ctx.register({id:'pane',area:'panes',title,data:{placement:'left',width:'310px'},render:()=>jsx(ArchivePane,{})})
    ctx.register({id:'reader',area:'routes',data:{path:PAGE},render:()=>jsx(Reader,{})})
  }
}
