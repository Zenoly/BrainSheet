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
    check(cards().length === 6 && cards()[0] === '集合运算与幂集','首屏卡片')
    check(one('#recommend-title').textContent === '待掌握知识点' &&
      document.querySelectorAll('#recommend .recommend-item').length === 3,'待掌握知识点')
    const cardHeight = () => one('#grid .tile').getBoundingClientRect().height
    const beforeExpanded = cardHeight()
    click('#recommend-toggle')
    check(document.querySelectorAll('#recommend .recommend-item').length === 72 && one('#recommend-toggle').textContent === '收起' &&
      one('#recommend-toggle').getAttribute('aria-expanded') === 'true','全部待掌握')
    check(Math.abs(cardHeight() - beforeExpanded) < 1,'展开不影响知识卡高度')
    click('#recommend-toggle')
    check(document.querySelectorAll('#recommend .recommend-item').length === 3 &&
      one('#recommend-toggle').getAttribute('aria-expanded') === 'false','收起待掌握')
    check(!document.querySelector('#play, #interval'),'无倒计时和自动轮换控件')
    click('#shuffle')
    check(!cards().includes('集合运算与幂集'),'换批')
    const batch=cards().join(',')
    check(one('#count').textContent==='共 72 个考点' && document.querySelectorAll('#filters [data-ch]').length===11,'速览考纲总数及章节')
    click('#all-topics')
    const syllabus=JSON.parse(one('#catalog').textContent).syllabusCards
    const actual=[...document.querySelectorAll('#grid h3 button')]
    check(actual.length===72 && actual.every((b,i)=>b.dataset.open===syllabus[i].id && b.textContent===syllabus[i].title),'全部卡片逐项一致')
    click('#all-topics')
    check(cards().join(',')===batch,'从完整列表返回原批次')
    for(const b of [...document.querySelectorAll('#filters [data-ch]')].slice(1)){
      const chapter=b.dataset.ch
      click('[data-ch="'+chapter+'"]')
      const titles=syllabus.filter(t=>t.code.startsWith(chapter+'-')).map(t=>t.title)
      check(titles.length && titles.join(',')===cards().join(','),'章节 '+chapter)
    }
    click('#grid [data-open="syllabus-10-02"]')
    check(one('#detail').open && one('#dialog-title').textContent.includes('Pólya'),'考纲详情')
    click('#inside [data-ai]')
    one('#question').value='怎么判断'
    one('#ask').requestSubmit()
    check(one('#result').textContent.includes('判断思路'),'考纲卡解析')
    click('#close')
    click('[data-ch="03"]')
    check(one('#count').textContent.includes('8 个考点'),'章节筛选')
    check(document.querySelectorAll('#heat [data-year]').length === 40,'热力图')
    const save = '#grid [data-save="syllabus-03-05"]'
    if (one(save).getAttribute('aria-pressed') === 'true') click(save)
    click(save)
    check(JSON.parse(localStorage.getItem(key)).includes('syllabus-03-05'),'收藏持久化')
    click('#heat [data-open="antisymmetry"][data-year="2023"]')
    check(one('#detail').open && one('#inside').textContent.includes('涉及 3 题'),'热力图详情')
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
    check(cards().includes('关系性质、合成与闭包'),'收藏页')
    click(save)
    check(!cards().includes('关系性质、合成与闭包'),'取消收藏')
    click('nav [data-mode="pairs"]')
    check(document.querySelectorAll('.pairtile').length === 8,'辨析')
    const before = one('#compare').textContent
    click('#cycle')
    check(before !== one('#compare').textContent,'侧栏切换')
    click('[data-ch="graphs"]')
    check(document.querySelectorAll('.pairtile').length === 2,'章节辨析')
    click('nav [data-mode="board"]')
    check(cards()[0] === '集合运算与幂集' && !one('#control').hidden,'返回知识速览可手动换批')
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
