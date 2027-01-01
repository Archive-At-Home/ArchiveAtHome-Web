import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import { h } from 'vue'
import ApiReferenceStandalone from './components/ApiReferenceStandalone.vue'
import HomePage from './components/HomePage.vue'
import ToolsPage from './components/ToolsPage.vue'
import StatsPage from './components/StatsPage.vue'
import AccountPage from './components/AccountPage.vue'
import AdminPage from './components/AdminPage.vue'
import PartnersPage from './components/PartnersPage.vue'
import NavAuthButton from './components/NavAuthButton.vue'
import LoginModal from './components/LoginModal.vue'
import TelegramMiniAppBridge from './components/TelegramMiniAppBridge.vue'
import AnalyticsTracker from './components/AnalyticsTracker.vue'
import './style.css'

const theme: Theme = {
  ...DefaultTheme,
  Layout() {
    return h(DefaultTheme.Layout, null, {
      'nav-bar-content-after': () => h(NavAuthButton),
      'layout-bottom': () => [
        h(AnalyticsTracker),
        h(LoginModal),
        h(TelegramMiniAppBridge),
      ],
    })
  },
  enhanceApp(ctx) {
    DefaultTheme.enhanceApp?.(ctx)
    ctx.app.component('ApiReferenceStandalone', ApiReferenceStandalone)
    ctx.app.component('HomePage', HomePage)
    ctx.app.component('ToolsPage', ToolsPage)
    ctx.app.component('StatsPage', StatsPage)
    ctx.app.component('AccountPage', AccountPage)
    ctx.app.component('AdminPage', AdminPage)
    ctx.app.component('PartnersPage', PartnersPage)
  },
}

export default theme
