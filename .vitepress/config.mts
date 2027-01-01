import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'Archive-At-Home',
  titleTemplate: ':title | Archive-At-Home',
  description: '开源分布式 E-Hentai / ExHentai 归档链接解析平台 — 让归档更简单',
  appearance: 'force-dark',
  cleanUrls: false,
  srcExclude: ['README.md'],
  head: [
    ['meta', { name: 'theme-color', content: '#020617' }],
    ['script', { src: 'https://telegram.org/js/telegram-web-app.js' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap',
      },
    ],
  ],
  themeConfig: {
    siteTitle: 'Archive-At-Home',
    outline: {
      level: [2, 3],
      label: '本页目录',
    },
    docFooter: {
      prev: '上一页',
      next: '下一页',
    },
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '菜单',
    darkModeSwitchLabel: '主题',
    search: {
      provider: 'local',
      options: {
        translations: {
          button: {
            buttonText: '搜索文档',
            buttonAriaLabel: '搜索文档',
          },
          modal: {
            noResultsText: '未找到相关内容',
            resetButtonTitle: '清除查询',
            footer: {
              selectText: '选择',
              navigateText: '切换',
              closeText: '关闭',
            },
          },
        },
      },
    },
    nav: [
      { text: '首页', link: '/' },
      { text: '状态', link: '/stats', activeMatch: '^/stats' },
      { text: '合作伙伴', link: '/partners', activeMatch: '^/partners' },
      { text: '文档', link: '/docs/guide/overview', activeMatch: '^/docs/guide/' },
      { text: 'API', link: '/docs/api/server', activeMatch: '^/docs/api/' },
      { text: '工具箱', link: '/tools', activeMatch: '^/tools' },
    ],
    sidebar: {
      '/docs/': [
        {
          text: '使用指南',
          collapsed: false,
          items: [
            { text: '平台概览', link: '/docs/guide/overview' },
            { text: '节点部署', link: '/docs/guide/node' },
          ],
        },
        {
          text: '开发者文档',
          collapsed: false,
          items: [
            { text: '第三方 Bot 开发指南', link: '/docs/guide/bot-dev' },
            { text: 'Server API 参考', link: '/docs/api/server' },
          ],
        },
        {
          text: '快捷入口',
          collapsed: false,
          items: [
            { text: '账户与在线解析', link: '/account' },
            { text: '实用工具与商店', link: '/tools' },
          ],
        },
      ],
    },
    socialLinks: [
      { icon: 'telegram', link: 'https://t.me/ArchiveAtHome' },
      { icon: 'github', link: 'https://github.com/Archive-At-Home/archive-at-home' },
    ],
  },
})
