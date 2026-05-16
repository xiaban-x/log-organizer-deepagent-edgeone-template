'use client';

import { createContext, useContext, useState, ReactNode } from 'react';

type Locale = 'zh' | 'en';

export const translations = {
  zh: {
    title: '日志分析器',
    description: 'AI 驱动的日志分析与分类',
    analyze: '分析',
    clear: '清除',
    totalEntries: '总条目',
    errors: '错误',
    warnings: '警告',
    info: '信息',
    paste: '粘贴日志进行分析',
    analyzing: '分析中...',
    analysisError: '分析错误',
    severityDistribution: '严重性分布',
    categoryBreakdown: '分类统计',
    topErrors: '主要错误',
    aiAnalysis: 'AI 分析',
    running: '运行中',
    pasteHint: '粘贴日志并点击"分析"开始',
    logInput: '日志输入',
    pasteOrDrop: '粘贴或拖放日志',
    placeholder: `在此粘贴日志或拖放日志文件...

支持格式：
• Nginx: 192.168.1.1 - - [10/May/2026:13:55:36] "GET /api/users HTTP/1.1" 500 1234
• JSON: {"level":"error","msg":"Connection timeout","timestamp":"2026-05-10T13:55:36Z"}
• App: [ERROR] 2026-05-10 13:55:36 Database connection pool exhausted`,
    dropFileHere: '拖放日志文件到此处',
    tryExample: '试试示例',
    diagnosis: '诊断与修复建议',
    rootCause: '根因分析',
    suggestion: '修复建议',
    noErrorsFound: '未发现错误。',
    time: '时间',
    message: '消息',
    category: '分类',
    severity: '严重性',
    critical: '严重',
    error: '错误',
    history: '分析历史',
    noHistory: '暂无历史记录',
    loadReport: '查看',
    deleteReport: '删除',
    historyLoading: '加载中...',
  },
  en: {
    title: 'Log Analyzer',
    description: 'AI-powered log analysis and classification',
    analyze: 'Analyze',
    clear: 'Clear',
    totalEntries: 'Total Entries',
    errors: 'Errors',
    warnings: 'Warnings',
    info: 'Info',
    paste: 'Paste logs to analyze',
    analyzing: 'Analyzing...',
    analysisError: 'Analysis Error',
    severityDistribution: 'Severity Distribution',
    categoryBreakdown: 'Category Breakdown',
    topErrors: 'Top Errors',
    aiAnalysis: 'AI Analysis',
    running: 'Running',
    pasteHint: 'Paste your logs and click "Analyze" to get started.',
    logInput: 'Log Input',
    pasteOrDrop: 'Paste or drop your logs',
    placeholder: `Paste your logs here or drop a log file...

Supported formats:
• Nginx: 192.168.1.1 - - [10/May/2026:13:55:36] "GET /api/users HTTP/1.1" 500 1234
• JSON: {"level":"error","msg":"Connection timeout","timestamp":"2026-05-10T13:55:36Z"}
• App: [ERROR] 2026-05-10 13:55:36 Database connection pool exhausted`,
    dropFileHere: 'Drop log file here',
    tryExample: 'Try example',
    diagnosis: 'Diagnosis & Recommendations',
    rootCause: 'Root Cause',
    suggestion: 'Fix Suggestion',
    noErrorsFound: 'No errors found.',
    time: 'Time',
    message: 'Message',
    category: 'Category',
    severity: 'Severity',
    critical: 'CRITICAL',
    error: 'ERROR',
    history: 'Analysis History',
    noHistory: 'No history yet',
    loadReport: 'View',
    deleteReport: 'Delete',
    historyLoading: 'Loading...',
  },
};

interface I18nContextType {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: typeof translations.zh;
}

const I18nContext = createContext<I18nContextType>({
  locale: 'zh',
  setLocale: () => {},
  t: translations.zh,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>('zh');
  const t = translations[locale];
  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
