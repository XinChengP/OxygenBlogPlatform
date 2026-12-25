'use client';

import React, { useEffect } from 'react';
import ImageGrid from './ImageGrid';
import TimeProgressWidget from './TimeProgressWidget';
import TodoWidget from './TodoWidget';
import { getAvatarPath, name } from '@/setting/AboutSetting';
import type { TodoConfig } from '@/types/todo';
import { Coffee } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { Live2DMessageHelper } from '@/utils/live2dMessageManager';
import { useAiSourceHashJump } from '@/utils/aiSourceJump';

interface ClientMomentsPageProps {
  moments: Array<{
    id: string;
    time: string;
    content: string;
    tags: string[];
    images?: string[];
    pinned?: boolean;
    filePath: string;
    /** 构建期由 MomentMarkdown 渲染好的正文 */
    renderedContent: React.ReactNode;
  }>;
  blogCount: number;
  blogTotalWordCount: number;
  blogs: Array<{ id: string; title: string; date: string; updatedAt?: string; category?: string; tags?: string[] }>;
  categoryCount: number;
  tagCount: number;
  todoConfig: TodoConfig;
}

function ClientMomentsPage({ moments, blogCount, blogTotalWordCount, blogs, categoryCount, tagCount, todoConfig }: ClientMomentsPageProps) {
  // 页面加载时发送Live2D欢迎消息
  useEffect(() => {
    Live2DMessageHelper.showMomentsMessage('PAGE_VISIT');
  }, []);

  // AI 来源跳转：问答面板引用某条动态时，url 携带 #moment-<id>，滚动定位并高亮
  useAiSourceHashJump('moment-');

  return (
    <div className="min-h-screen">
      <div className="container mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-[80px] pb-16">
        <PageHeader
          title="个人动态"
          description="日常发癫"
          size="lg"
          className="mb-12"
        />

        <div className="flex flex-col lg:flex-row gap-8 justify-center">
          {/* 左边：动态内容（70%宽度） */}
          <div className="lg:w-7/12 max-w-xl space-y-4">
            {(() => {
              // 混合动态和博客文章，按时间倒序排序
              const allItems = [
                ...moments.map(moment => ({
                  type: 'moment',
                  id: moment.id,
                  time: new Date(moment.time).getTime(),
                  pinned: moment.pinned || false,
                  data: moment
                })),
                ...blogs.map(blog => ({
                  type: 'blog',
                  id: blog.id,
                  // 使用发布时间进行排序，而非更新时间
                  time: new Date(blog.date).getTime(),
                  pinned: false,
                  data: blog
                }))
              ];
              
              // 按置顶状态和时间倒序排序
              allItems.sort((a, b) => {
                // 置顶的动态优先显示
                if (a.pinned && !b.pinned) return -1;
                if (!a.pinned && b.pinned) return 1;
                // 都置顶或都不置顶时，按时间倒序排序
                return b.time - a.time;
              });
              
              if (allItems.length === 0) {
                return (
                  /* 空状态：内容流卡片改近实色，圆角统一 xl，阴影引用令牌 */
                  <div className="p-10 rounded-xl border transition-[box-shadow,border-color] duration-300 bg-card/95 border-border shadow-card text-center">
                    <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-br from-primary/25 to-primary/5 flex items-center justify-center">
                      <Coffee className="w-8 h-8 text-primary/70" aria-hidden="true" />
                    </div>
                    <h3 className="text-xl font-semibold mb-2">暂无动态</h3>
                    <p className="text-muted-foreground">还没有发布任何动态，快来添加第一条吧！</p>
                  </div>
                );
              }
              
              return allItems.map(item => {
                if (item.type === 'moment') {
                  const moment = item.data as { id: string; time: string; content: string; tags: string[]; images?: string[]; pinned?: boolean; filePath: string; renderedContent: React.ReactNode };
                  return (
                    <div
                      key={moment.id}
                      id={`moment-${moment.id}`}
                      className="p-5 rounded-xl border transition-[box-shadow,border-color] duration-300 bg-card/95 border-border shadow-card hover:shadow-card-hover hover:border-primary/30 scroll-mt-24"
                    >
                      {/* 社交媒体风格头部：头像 + 昵称 + 时间 + 置顶标签 */}
                      <div className="flex items-center justify-between mb-3 pb-3 border-b border-border/30">
                        <div className="flex items-center gap-3">
                          {/* 用户头像 */}
                          <img
                            src={getAvatarPath()}
                            alt={name}
                            className="w-10 h-10 rounded-full object-cover border border-border/50 shadow-sm"
                          />
                          <div className="flex flex-col">
                            {/* 用户昵称 */}
                            <span className="text-sm font-semibold text-foreground">{name}</span>
                            {/* 发布时间 */}
                            <span className="text-xs text-muted-foreground">{moment.time}</span>
                          </div>
                        </div>
                        {/* 置顶标签 */}
                        {moment.pinned && (
                          <span className="text-xs px-2 py-1 rounded-full bg-primary/15 text-primary-strong font-medium flex items-center gap-1">
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M16 12V4H17V2H7V4H8V12L6 14V16H11.2V22H12.8V16H18V14L16 12Z" />
                            </svg>
                            置顶
                          </span>
                        )}
                      </div>
                      {/* 动态内容区域：正文已在构建期由 MomentMarkdown 渲染 */}
                      <div className="text-foreground text-sm leading-relaxed">
                        {moment.renderedContent}
                        
                        {/* 图片九宫格 */}
                        {moment.images && moment.images.length > 0 && (
                          <ImageGrid images={moment.images} />
                        )}
                      </div>
                    </div>
                  );
                } else {
                  const blog = item.data as { id: string; title: string; date: string; updatedAt?: string };
                  return (
                    <div
                      key={blog.id}
                      className="group rounded-xl border transition-[box-shadow,border-color] duration-300 bg-card/95 border-border shadow-card hover:shadow-card-hover hover:border-primary/30 overflow-hidden"
                    >
                      {/* 博客发布记录卡片：保留左侧彩色边条区分类型，头部骨架与上方动态卡对齐
                          （左侧图标位 + 双行文字、右侧胶囊标签、底部分隔线），避免看起来像未完成的裸列表项 */}
                      <div className="flex">
                        {/* 左侧彩色边条（略提饱和度，原浅渐变在白卡上几乎看不见） */}
                        <div className="w-1 bg-gradient-to-b from-primary to-primary/50 flex-shrink-0"></div>
                        {/* 内容区域：内边距与正式动态卡 p-5 保持一致 */}
                        <div className="p-5 flex-1">
                          <div className="flex items-center justify-between gap-3 mb-3 pb-3 border-b border-border/30">
                            <div className="flex items-center gap-3 min-w-0">
                              {/* 文章图标圆角方块：替代动态卡头像位置，统一头部视觉锚点 */}
                              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary-strong flex items-center justify-center shrink-0">
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                  <polyline points="14 2 14 8 20 8"></polyline>
                                  <line x1="16" y1="13" x2="8" y2="13"></line>
                                  <line x1="16" y1="17" x2="8" y2="17"></line>
                                  <polyline points="10 9 9 9 8 9"></polyline>
                                </svg>
                              </div>
                              {/* 与动态卡「昵称 + 时间」对应的双行文字 */}
                              <div className="flex flex-col">
                                <span className="text-sm font-semibold text-foreground">发布了新文章</span>
                                <span className="text-xs text-muted-foreground">{blog.date}</span>
                              </div>
                            </div>
                            {/* 右侧类型胶囊：位置与动态卡「置顶」标签一致 */}
                            <span className="text-xs px-2 py-1 rounded-full bg-primary/10 text-primary-strong font-medium shrink-0">文章</span>
                          </div>
                          {/* 文章标题链接：悬停整卡标题变品牌深蓝，替代原先一行孤立标题 */}
                          <a
                            href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/blogs/${encodeURIComponent(blog.id)}`}
                            className="font-heading text-base font-semibold leading-snug text-foreground group-hover:text-primary-strong transition-colors duration-200 line-clamp-2"
                          >
                            {blog.title}
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                }
              });
            })()}
          </div>

          {/* 右边：预留小组件（30%宽度） */}
          <div className="lg:w-3/12 max-w-md space-y-6">
            {/* 关于我卡片：侧栏卡片统一走全站玻璃令牌 glass-card-strong，圆角统一 xl */}
            <div className="p-6 rounded-xl border glass-card-strong">
              <div className="text-center mb-4">
                <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/about`} className="block w-20 h-20 rounded-full mx-auto mb-4 overflow-hidden border-2 border-primary/30 shadow-card hover:shadow-card-hover transition-shadow">
                  <img 
                    src={getAvatarPath()} 
                    alt="Avatar" 
                    className="w-full h-full object-cover"
                  />
                </a>
                <h3 className="text-xl font-bold mb-1"><a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/about`} className="hover:text-primary transition-colors">{name.split('').join(' ')}</a></h3>
                <div className="text-sm text-muted-foreground mb-3">佬啊，佬啊，怎么是纸片啊</div>
                <div className="flex justify-center space-x-1.5">
                  <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/moments`} className="text-center hover:text-primary transition-colors min-w-[45px]">
                    <div className="text-lg font-semibold">{moments.length}</div>
                    <div className="text-xs text-muted-foreground">动态</div>
                  </a>
                  <div className="w-px h-6 bg-border/50"></div>
                  <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/blogs`} className="text-center hover:text-primary transition-colors min-w-[45px]">
                    <div className="text-lg font-semibold">{blogCount}</div>
                    <div className="text-xs text-muted-foreground">博客</div>
                  </a>
                  <div className="w-px h-6 bg-border/50"></div>
                  <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/blogs`} className="text-center hover:text-primary transition-colors min-w-[45px]">
                    <div className="text-lg font-semibold">{categoryCount}</div>
                    <div className="text-xs text-muted-foreground">分类</div>
                  </a>
                  <div className="w-px h-6 bg-border/50"></div>
                  <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/archive`} className="text-center hover:text-primary transition-colors min-w-[45px]">
                    <div className="text-lg font-semibold">{tagCount}</div>
                    <div className="text-xs text-muted-foreground">标签</div>
                  </a>
                </div>
                
                <div className="mt-2 pt-2 border-t border-border/50">
                  <div className="flex justify-center space-x-4">
                    <div className="text-center min-w-[80px]">
                      <div className="text-lg font-semibold">{blogTotalWordCount.toLocaleString()}</div>
                      <div className="text-xs text-muted-foreground">博客总字数</div>
                    </div>
                    <div className="w-px h-6 bg-border/50"></div>
                    <div className="text-center min-w-[80px]">
                      <div className="text-lg font-semibold">{moments.reduce((total, moment) => total + moment.content.length, 0).toLocaleString()}</div>
                      <div className="text-xs text-muted-foreground">动态总字数</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>



            {/* 公告板：侧栏卡片统一走全站玻璃令牌 glass-card-strong，圆角统一 xl */}
            <div className="p-4 rounded-xl border glass-card-strong">
              <h3 className="text-lg font-semibold flex items-center gap-2 mb-3">
                <span className="w-2 h-6 bg-primary rounded-full"></span>
                公告板
              </h3>
              <div className="p-3 rounded-md bg-primary/5 border-l-2 border-primary">
                <div className="text-muted-foreground text-sm">阿巴阿巴</div>
              </div>
            </div>

            {/* 日历小组件：侧栏卡片统一走全站玻璃令牌 glass-card-strong，圆角统一 xl */}
            <div className="p-6 rounded-xl border glass-card-strong">
              <div className="calendar">
                <div className="text-center mb-4">
                  <div className="text-lg font-medium">{new Date().getFullYear()}年 {new Date().toLocaleString('zh-CN', { month: 'long' })}</div>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs mb-2">
                  {['一', '二', '三', '四', '五', '六', '日'].map(day => (
                    <div key={day} className="font-medium text-muted-foreground py-1">{day}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs">
                  {Array.from({ length: 42 }, (_, i) => {
                    const date = new Date();
                    const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
                    const startDate = new Date(firstDay);
                    // 调整起始日期，使周一成为第一天
                    const dayOfWeek = firstDay.getDay();
                    const offset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
                    startDate.setDate(startDate.getDate() - offset);
                    const currentDate = new Date(startDate);
                    currentDate.setDate(startDate.getDate() + i);
                    
                    const isCurrentMonth = currentDate.getMonth() === date.getMonth();
                    const isToday = currentDate.toDateString() === new Date().toDateString();
                    
                    return (
                      <div 
                        key={i} 
                        className={`aspect-square flex items-center justify-center rounded transition-colors ${isToday ? 'bg-primary text-primary-foreground font-medium' : isCurrentMonth ? 'text-foreground hover:bg-muted' : 'text-muted-foreground'}`}
                      >
                        {currentDate.getDate()}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 时光轴/进度条小组件 */}
            <TimeProgressWidget />

            {/* 待办事件小组件 */}
            <TodoWidget config={todoConfig} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default ClientMomentsPage;