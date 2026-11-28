import type { Entry, Library } from './library/model';
import { asset } from './assets';

const initialDate = new Date(2026, 3, 16, 10, 30).getTime();
const entry = (id: string, parentId: string | null, title: string, content?: string): Entry => ({
  id, parentId, title, kind: content === undefined ? 'folder' : 'doc',
  content: content ?? '', format: 'lake', updatedAt: initialDate,
});

const image = encodeURIComponent(JSON.stringify({
  src: asset('design-cover.webp'), name: 'Sage 品牌设计指南', width: 1600, height: 416,
  originWidth: 1600, originHeight: 416, status: 'done', style: 'none',
}));

const overview = `
<p><card type="inline" name="image" value="data:${image}"></card></p>
<h2 id="introduction">设计概述</h2>
<p>Sage 是一套源于自然的产品设计语言。我们将植物的色彩、纸张的质感与清晰的结构融入界面，希望每一次使用都轻松、专注。</p>
<h2 id="principles">核心原则</h2>
<h3 id="clarity">清晰</h3><p>先呈现用户当前需要的信息。用明确的层级和直白的文字，让人一眼找到下一步。</p>
<h3 id="restraint">克制</h3><p>给内容留出呼吸的空间。颜色与动效只在传达状态、引导操作时出现。</p>
<h3 id="consistency">一致</h3><p>相同的任务沿用相同的命名、布局和反馈，让已有的经验可以迁移。</p>
<h2 id="visual-language">视觉语言</h2>
<p>以鼠尾草绿为品牌主色，搭配中性的纸白与墨色。正文使用易读的无衬线字体，品牌封面使用衬线字体。</p>
<table><tbody><tr><th><p>设计元素</p></th><th><p>使用场景</p></th></tr><tr><td><p>品牌绿</p></td><td><p>主要操作、选中状态与品牌标识</p></td></tr><tr><td><p>中性色</p></td><td><p>正文、边框、辅助信息与背景</p></td></tr></tbody></table>
<h2 id="application">应用规范</h2><p>评审前检查主操作是否清晰、文字对比度是否充足，以及页面在窄屏下是否仍然可用。</p>
<h2 id="references">参考资料</h2><p>在左侧的「基础规范」中查阅色彩、字体和间距，在「组件指南」中查阅具体组件的用法。</p>`;

export const seed: Library = {
  activeId: 'brand', collapsed: ['components', 'archive'], entries: [
    entry('guide', null, '使用指南', '<h2>开始编辑</h2><p>在目录中选择文档，点击标题或正文即可修改。输入斜杠 / 可以插入表格、图片、代码块和公式。</p><h2>整理知识库</h2><p>点击目录旁的加号新建文档或分组。拖动条目可调整顺序；拖到分组或文档的中间，就能把它变成对方的子项，标题前的箭头用来展开或收起子项。</p><h2>保存与导出</h2><p>修改会自动保存到此浏览器。通过右上角的更多菜单可以导出 Markdown 或保留卡片格式的 Lake 文件。</p>'),
    entry('foundations', null, '基础规范'),
    { ...entry('brand', 'foundations', '品牌设计指南', overview), relatedIds: ['color', 'typography', 'spacing'] },
    entry('color', 'foundations', '色彩系统', '<h2>品牌色</h2><p>鼠尾草绿承载品牌识别，主要操作统一使用深绿色。</p><h2>功能色</h2><p>成功、警告和错误分别使用绿色、琥珀色和红色。搭配文字与图标说明状态。</p><h2>中性色</h2><p>把高对比度留给正文和操作，用浅灰色区分边界与次要信息。</p>'),
    entry('typography', 'foundations', '字体与排版', '<h2>字体选择</h2><p>界面使用系统无衬线字体，长文重视字形辨识度。</p><h2>文字层级</h2><p>标题描述主题，正文承载内容，说明文字补充背景。</p>'),
    entry('spacing', 'foundations', '间距与布局', '<h2>间距单位</h2><p>使用 4 像素为基本单位组织组件间距。</p><h2>内容宽度</h2><p>长文采用居中的阅读栏。让每一行文字保持舒适长度。</p>'),
    entry('components', null, '组件指南'),
    entry('buttons', 'components', '按钮', '<h2>主要按钮</h2><p>一组操作只突出一个主操作。</p><h2>次要按钮</h2><p>用简洁的动词说明点击后会发生什么。</p>'),
    entry('forms', 'components', '表单', '<h2>字段标签</h2><p>每个输入框都有明确的标签，错误提示指明可采取的修正措施。</p>'),
    entry('patterns', null, '设计实践'),
    entry('review', 'patterns', '设计评审清单', '<h2>评审前</h2><ul><li>写下本次评审需要做出的决定</li><li>准备关键页面与边界状态</li></ul><h2>评审后</h2><p>整理结论并分配后续动作。</p>'),
    entry('handoff', 'patterns', '交付与协作', '<h2>交付内容</h2><p>交付包含页面、组件状态、交互说明与可复用资源。</p>'),
    entry('archive', null, '归档'),
    entry('changelog', 'archive', '修订记录', '<h2>第一版</h2><p>整理基础规范、常用组件和设计评审清单。</p>'),
  ],
};
