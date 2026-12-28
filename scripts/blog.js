// blog.js

// 动态显示 Banner
function setupBanner() {
    const banner = document.querySelector('.blog-banner');
    const bannerImage = banner.querySelector('img');

    // 如果没有 Banner 图片，隐藏 Banner 区
    if (!bannerImage || bannerImage.src.includes('placeholder.jpg')) {
        banner.style.display = 'none';
    } else {
        banner.style.display = 'block';
    }
}

// CSS controls open height, so a change of width or a late image cannot clip the body.
function setupCollapsibleSections() {
    for (const section of document.querySelectorAll('.collapsible-container')) {
        const header = section.querySelector('.collapsible-header');
        const content = section.querySelector('.collapsible-content');
        if (!header || !content) continue;
        header.setAttribute('role', 'button');
        header.setAttribute('aria-expanded', section.classList.contains('active'));
        header.tabIndex = 0;
        header.addEventListener('click', () => {
            header.setAttribute('aria-expanded', section.classList.toggle('active'));
        });
        header.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                header.click();
            }
        });
    }
}

// 初始化博客页功能
export function setupBlog() {

    // 动态显示 Banner
    if (document.querySelector('.blog-banner')) {
        setupBanner();
    }

    // 代码块复制功能
    setupCodeBlocks();
    
    // 初始化可折叠模块
    setupCollapsibleSections();
}

// 代码块功能设置
function setupCodeBlocks() {
    const copyButtons = document.querySelectorAll('.copy-button');
    
    copyButtons.forEach(button => {
        button.addEventListener('click', () => {
            // 获取相关代码块
            const codeBlock = button.closest('.code-block');
            const codeContent = codeBlock.querySelector('code').textContent;
            
            // 创建临时文本区域复制到剪贴板
            const textarea = document.createElement('textarea');
            textarea.value = codeContent;
            textarea.style.position = 'absolute';
            textarea.style.left = '-9999px';
            document.body.appendChild(textarea);
            textarea.select();
            
            try {
                // 尝试使用旧方法复制
                const successful = document.execCommand('copy');
                if (successful) {
                    // 复制成功反馈
                    button.textContent = '已复制!';
                    button.style.backgroundColor = '#4CAF50';
                    button.style.color = 'white';
                } else {
                    throw new Error('复制失败');
                }
            } catch (err) {
                // 如果旧方法失败，尝试使用Clipboard API
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(codeContent)
                        .then(() => {
                            button.textContent = '已复制!';
                            button.style.backgroundColor = '#4CAF50';
                            button.style.color = 'white';
                        })
                        .catch(err => {
                            console.error('复制失败:', err);
                            button.textContent = '复制失败';
                            button.style.backgroundColor = '#f44336';
                            button.style.color = 'white';
                        });
                } else {
                    console.error('复制失败:', err);
                    button.textContent = '复制失败';
                    button.style.backgroundColor = '#f44336';
                    button.style.color = 'white';
                }
            }
            
            // 移除临时文本区域
            document.body.removeChild(textarea);
            
            // 2秒后恢复原样
            setTimeout(() => {
                button.textContent = '复制';
                button.style.backgroundColor = '';
                button.style.color = '';
            }, 2000);
        });
    });
}

export function mount({position}) {
    setupBlog();
    const sections = [...document.querySelectorAll('.collapsible-container')];
    if (position.expanded) {
        sections.forEach((section, i) => {
            const open = position.expanded.includes(i);
            section.classList.toggle('active', open);
            section.querySelector('.collapsible-header')?.setAttribute('aria-expanded', String(open));
        });
    }
    return {snapshot: () => ({expanded: sections.flatMap((el, i) => el.classList.contains('active') ? [i] : [])})};
}
