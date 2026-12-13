import React, { useEffect, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Quote,
  Sparkles,
  Underline as UnderlineIcon
} from 'lucide-react';
import {
  autoEstruturarEstudoHtml,
  sanitizarHtmlEstudo,
  textoParaHtmlEstudo
} from '../utils/estudosCelulaUtils';

export default function EditorEstudoRico({ value = '', onChange }) {
  const isInternalUpdate = useRef(false);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextAlign.configure({
        types: ['heading', 'paragraph']
      })
    ],
    content: textoParaHtmlEstudo(value),
    editorProps: {
      transformPastedHTML: (html) => sanitizarHtmlEstudo(html)
    },
    onUpdate: ({ editor: ed }) => {
      isInternalUpdate.current = true;
      onChange?.(ed.getHTML());
    }
  });

  useEffect(() => {
    if (!editor) return;
    if (isInternalUpdate.current) {
      isInternalUpdate.current = false;
      return;
    }
    const htmlConvertido = textoParaHtmlEstudo(value);
    const atual = editor.getHTML();
    const vazioEditor = atual === '<p></p>' || atual === '';
    const vazioValor = htmlConvertido === '<p></p>' || htmlConvertido === '';
    if (vazioEditor && vazioValor) return;
    if (htmlConvertido !== atual) {
      editor.commands.setContent(htmlConvertido, false);
    }
  }, [value, editor]);

  const handleAutoEstruturar = () => {
    if (!editor) return;
    const atualHtml = editor.getHTML();
    const estruturado = autoEstruturarEstudoHtml(atualHtml);
    if (estruturado) {
      isInternalUpdate.current = true;
      editor.commands.setContent(estruturado, false);
      onChange?.(estruturado);
    }
  };

  const btn = (ativo, onClick, icon, titulo, label = null) => (
    <button
      type="button"
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      title={titulo}
      aria-label={titulo}
      className={`h-8 ${label ? 'px-2 gap-1' : 'w-8'} rounded-lg flex items-center justify-center transition cursor-pointer text-[11px] font-bold ${
        ativo
          ? 'bg-blue-600 text-white shadow-2xs'
          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1c2b4a]'
      }`}
    >
      {icon}
      {label && <span>{label}</span>}
    </button>
  );

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#2b3954] bg-slate-50 dark:bg-[#17223b] overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/30">
      <style>{`
        .estudo-editor-tiptap .ProseMirror {
          min-height: 210px;
          max-height: 360px;
          overflow-y: auto;
          padding: 14px 16px;
          outline: none;
          font-size: 13.5px;
          line-height: 1.65;
          hyphens: none !important;
          -webkit-hyphens: none !important;
        }
        .estudo-editor-tiptap .ProseMirror h2 {
          font-size: 15.5px;
          font-weight: 800;
          color: #1e3a8a;
          border-left: 3.5px solid #10b981;
          padding: 4px 10px;
          background: rgba(16, 185, 129, 0.08);
          border-radius: 0 8px 8px 0;
          margin: 1rem 0 0.55rem 0;
        }
        html.dark .estudo-editor-tiptap .ProseMirror h2 {
          color: #6ee7b7;
          background: rgba(16, 185, 129, 0.14);
        }
        .estudo-editor-tiptap .ProseMirror h3 {
          font-size: 14.5px;
          font-weight: 800;
          color: #0369a1;
          border-bottom: 1.5px solid rgba(56, 189, 248, 0.35);
          padding-bottom: 3px;
          margin: 0.85rem 0 0.5rem 0;
        }
        html.dark .estudo-editor-tiptap .ProseMirror h3 {
          color: #7dd3fc;
        }
        .estudo-editor-tiptap .ProseMirror blockquote {
          border-left: 3px solid #f59e0b;
          background: rgba(245, 158, 11, 0.08);
          padding: 8px 12px;
          border-radius: 0 10px 10px 0;
          margin: 0.65rem 0;
          font-style: italic;
        }
        .estudo-editor-tiptap .ProseMirror p {
          margin: 0 0 0.65rem 0;
        }
        .estudo-editor-tiptap .ProseMirror p:last-child {
          margin-bottom: 0;
        }
        .estudo-editor-tiptap .ProseMirror ul {
          list-style-type: disc;
          padding-left: 1.25rem;
          margin: 0.4rem 0 0.7rem;
        }
        .estudo-editor-tiptap .ProseMirror ol {
          list-style-type: decimal;
          padding-left: 1.25rem;
          margin: 0.4rem 0 0.7rem;
        }
      `}</style>

      {/* Barra de Ferramentas */}
      {editor && (
        <div className="px-2.5 py-1.5 bg-slate-100/90 dark:bg-[#0d162a] border-b border-slate-200 dark:border-[#24334f] flex flex-wrap items-center gap-1">
          {btn(editor.isActive('heading', { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), <Heading2 size={15} />, 'Tópico Principal', 'Tópico')}
          {btn(editor.isActive('heading', { level: 3 }), () => editor.chain().focus().toggleHeading({ level: 3 }).run(), <Heading3 size={15} />, 'Subtítulo', 'Subtítulo')}
          {btn(editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run(), <Quote size={14} />, 'Citação / Versículo')}

          <span className="w-px h-5 bg-slate-300 dark:bg-[#2b3954] mx-0.5" />

          {btn(editor.isActive('bold'), () => editor.chain().focus().toggleBold().run(), <Bold size={15} />, 'Negrito (Ctrl+B)')}
          {btn(editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run(), <Italic size={15} />, 'Itálico (Ctrl+I)')}
          {btn(editor.isActive('underline'), () => editor.chain().focus().toggleUnderline().run(), <UnderlineIcon size={15} />, 'Sublinhado (Ctrl+U)')}

          <span className="w-px h-5 bg-slate-300 dark:bg-[#2b3954] mx-0.5" />

          {btn(editor.isActive({ textAlign: 'left' }), () => editor.chain().focus().setTextAlign('left').run(), <AlignLeft size={15} />, 'Alinhar à esquerda')}
          {btn(editor.isActive({ textAlign: 'center' }), () => editor.chain().focus().setTextAlign('center').run(), <AlignCenter size={15} />, 'Centralizar')}
          {btn(editor.isActive({ textAlign: 'right' }), () => editor.chain().focus().setTextAlign('right').run(), <AlignRight size={15} />, 'Alinhar à direita')}
          {btn(editor.isActive({ textAlign: 'justify' }), () => editor.chain().focus().setTextAlign('justify').run(), <AlignJustify size={15} />, 'Justificar parágrafo')}

          <span className="w-px h-5 bg-slate-300 dark:bg-[#2b3954] mx-0.5" />

          {btn(editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run(), <List size={15} />, 'Lista com marcadores')}
          {btn(editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered size={15} />, 'Lista numerada')}

          <span className="w-px h-5 bg-slate-300 dark:bg-[#2b3954] mx-0.5" />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleAutoEstruturar();
            }}
            title="Organiza automaticamente o texto em tópicos, subtítulos, citações e parágrafos menores"
            className="h-8 px-2.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shadow-2xs"
          >
            <Sparkles size={13} />
            <span>Auto-Estruturar</span>
          </button>

          {btn(false, () => editor.chain().focus().clearNodes().unsetAllMarks().setTextAlign('left').run(), <Eraser size={14} />, 'Limpar formatação')}
        </div>
      )}

      <div className="estudo-editor-tiptap text-slate-800 dark:text-slate-100">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
