// 仅注入单独的冒烟测试页面。恢复运行前的本机收藏。
{
  let passed = 0
  const one = selector => {
    const node = document.querySelector(selector)
    if (!node) throw new Error('找不到 ' + selector)
    return node
  }
  const check = (condition, label) => {
    if (!condition) throw new Error(label)
    passed++
  }
  const click = selector => one(selector).click()
  const cards = () => [...document.querySelectorAll('#grid h3')].map(node => node.textContent)
  const output = document.createElement('pre')
  document.body.prepend(output)
  const key = 'brainsheet-v2'
  const previous = localStorage.getItem(key)
  try {
    check(cards().length === 6 && cards()[0] === '交集','首屏卡片')
    check(one('#recommend-title').textContent === '待掌握知识点' &&
      document.querySelectorAll('#recommend .recommend-item').length === 3,'待掌握知识点')
    const cardHeight = () => one('#grid .tile').getBoundingClientRect().height
    const beforeExpanded = cardHeight()
    click('#recommend-toggle')
    check(document.querySelectorAll('#recommend .recommend-item').length === 32 &&
      one('#recommend-toggle').getAttribute('aria-expanded') === 'true','全部待掌握')
    check(Math.abs(cardHeight() - beforeExpanded) < 1,'展开不影响知识卡高度')
    click('#recommend-toggle')
    check(document.querySelectorAll('#recommend .recommend-item').length === 3 &&
      one('#recommend-toggle').getAttribute('aria-expanded') === 'false','收起待掌握')
    check(!document.querySelector('#play, #interval'),'无倒计时和自动轮换控件')
    click('#shuffle')
    check(!cards().includes('交集'),'换批')
    click('[data-ch="relations"]')
    check(one('#count').textContent.includes('8 个考点'),'章节筛选')
    check(document.querySelectorAll('#profile .profile-topic').length === 3 &&
      one('#profile [data-coach="open"]'),'默认三章与训练入口')
    check(document.querySelectorAll('#progress-guide .status-guide-row').length === 4,'能力状态说明')
    check(one('#progress-guide [data-coach="topic"]').dataset.code,'考点去学习入口')
    click('#profile-toggle')
    const expandedProgress = one('#profile-chart')
    const canScroll = expandedProgress.scrollHeight > expandedProgress.clientHeight
    const nineVisible = document.querySelectorAll('#profile .profile-topic').length === 9
    click('#profile-toggle')
    check(nineVisible && canScroll && document.querySelectorAll('#profile .profile-topic').length === 3,
      '章节进度展开滑动与收起')
    click('#guide-all')
    check(one('#guide-dialog').open &&
      document.querySelectorAll('#guide-dialog .status-guide-row').length === 10,'全部考点弹窗')
    check(!!one('#guide-dialog [data-coach="topic"]'),'弹窗内去学习入口')
    click('#guide-next')
    check(one('#guide-page').textContent.includes('第 2 / 6 页'),'考点翻页')
    click('#guide-prev')
    check(one('#guide-page').textContent.includes('第 1 / 6 页'),'考点上一页')
    click('#guide-dialog .icon')
    check(!one('#guide-dialog').open,'关闭全部考点')
    const save = '#grid [data-save="antisymmetry"]'
    if (one(save).getAttribute('aria-pressed') === 'true') click(save)
    click(save)
    check(JSON.parse(localStorage.getItem(key)).includes('antisymmetry'),'收藏持久化')
    click('#grid [data-open="antisymmetry"]')
    check(one('#detail').open && one('#inside').textContent.includes('反对称性'),'知识点详情')
    const beforeDialog = cards().join(',')
    click('#inside [data-ai]')
    const ask = query => {
      one('#question').value = query
      one('#ask').requestSubmit()
      return one('#result').textContent
    }
    check(ask('和对称性有什么区别？').includes('恒等关系'),'自然语言')
    check(ask('R={(1,2),(2,1)}').includes('不满足反对称性'),'反例')
    check(ask('R={(1,2),(2,)}').includes('请提供完整'),'残缺输入')
    check(ask('R={(1,1),(1,2)}').startsWith('满足'),'正例')
    click('#close')
    check(cards().join(',') === beforeDialog,'关闭详情保留原批次')
    click('#user-btn')
    check(one('#user-menu').hidden === false,'账户设置下拉框')
    click('#user-menu [data-mode="saved"]')
    check(cards().includes('反对称性'),'收藏页')
    click(save)
    check(!cards().includes('反对称性'),'取消收藏')
    click('nav [data-mode="pairs"]')
    check(document.querySelectorAll('.pairtile').length === 8,'辨析')
    const before = one('#compare').textContent
    click('#cycle')
    check(before !== one('#compare').textContent,'侧栏切换')
    click('[data-ch="graphs"]')
    check(document.querySelectorAll('.pairtile').length === 2,'章节辨析')
    click('nav [data-mode="board"]')
    check(cards()[0] === '交集' && !one('#control').hidden,'返回知识速览可手动换批')
    output.textContent = 'PASS ' + passed + ' 项浏览器检查'
    output.dataset.status = 'passed'
  } catch (error) {
    output.textContent = 'FAIL ' + error.message
    output.dataset.status = 'failed'
    throw error
  } finally {
    if (previous === null) localStorage.removeItem(key)
    else localStorage.setItem(key,previous)
  }
}
