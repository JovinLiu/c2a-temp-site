'use client';
import { useState } from 'react';
import { useAgreementApp } from './app/useAgreementApp.js';

export default function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { activeEditor, setActiveEditor, active, savedAt, exportJson, importJson, resetTemplate } =
    useAgreementApp();

  const ActiveSidebar = active.Sidebar;
  const ActivePreview = active.Preview;
  const sidebarToggleLabel = sidebarCollapsed
    ? 'Show editor / 展开编辑栏'
    : 'Hide editor / 收起编辑栏';

  const sidebarProps = {
    data: active.data,
    update: active.update,
    onPrint: () => window.print(),
    onExport: exportJson,
    onImport: importJson,
    onReset: resetTemplate,
    activeEditor,
    onEditorChange: setActiveEditor,
  };

  return (
    <div className={`app-shell${sidebarCollapsed ? ' app-shell--sidebar-collapsed' : ''}`}>
      <button
        className="sidebar-collapse-toggle no-print"
        type="button"
        aria-label={sidebarToggleLabel}
        title={sidebarToggleLabel}
        aria-expanded={!sidebarCollapsed}
        aria-controls="agreement-sidebar"
        onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d={sidebarCollapsed ? 'm9 5 7 7-7 7' : 'm15 5-7 7 7 7'}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <ActiveSidebar {...sidebarProps} />

      <main className="preview-area">
        <div className="preview-toolbar">
          <span>
            {active.displayName} · Auto-saved at {savedAt || '—'}
          </span>
          <button className="button button--primary" type="button" onClick={() => window.print()}>
            Print / Save PDF / 打印或保存 PDF
          </button>
        </div>
        <ActivePreview data={active.data} update={active.update} />
      </main>
    </div>
  );
}
