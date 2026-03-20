"use client"

import { useState, useEffect, Suspense } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  PenTool,
  Users,
  Globe,
  FileText,
  MessageSquare,
  Plus,
  Search,
  Loader2,
  ArrowLeft,
  Sparkles,
  FolderOpen,
} from "lucide-react"
import { useSearchParams } from "next/navigation"
import { toast } from "sonner"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { ThemeToggle } from "@/components/theme-toggle"

interface KnowledgeEntry {
  id: string
  entryType: string
  title: string
  content: any
  tags: string[]
  createdAt: string
}

interface Project {
  id: string
  title: string
  description: string | null
  genre: string | null
}

const entryTypes = [
  { value: "character", label: "人物设定", icon: Users },
  { value: "world", label: "世界观", icon: Globe },
  { value: "plot", label: "剧情设定", icon: FileText },
  { value: "scene", label: "场景素材", icon: MessageSquare },
  { value: "dialogue", label: "对话模板", icon: MessageSquare },
]

function KnowledgePageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const urlProjectId = searchParams.get("projectId")

  const [selectedProjectId, setSelectedProjectId] = useState<string>(urlProjectId || "")
  const [projects, setProjects] = useState<Project[]>([])
  const [entries, setEntries] = useState<KnowledgeEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [activeType, setActiveType] = useState("character")
  const [searchQuery, setSearchQuery] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [viewDialogOpen, setViewDialogOpen] = useState(false)
  const [selectedEntry, setSelectedEntry] = useState<KnowledgeEntry | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [aiGenerating, setAiGenerating] = useState(false)

  // 表单状态
  const [formTitle, setFormTitle] = useState("")
  const [formContent, setFormContent] = useState("")
  const [formTags, setFormTags] = useState("")

  // 获取项目列表
  useEffect(() => {
    async function fetchProjects() {
      try {
        const res = await fetch("/api/projects")
        if (res.ok) {
          const data = await res.json()
          setProjects(data.projects || [])
        }
      } catch (error) {
        console.error("Failed to fetch projects:", error)
      } finally {
        setProjectsLoading(false)
      }
    }
    fetchProjects()
  }, [])

  // 同步 URL 参数到选中的项目
  useEffect(() => {
    if (urlProjectId) {
      setSelectedProjectId(urlProjectId)
    }
  }, [urlProjectId])

  // 获取知识库条目
  useEffect(() => {
    if (!projectsLoading) {
      fetchEntries()
    }
  }, [activeType, selectedProjectId, projectsLoading])

  async function fetchEntries() {
    setLoading(true)
    try {
      const params = new URLSearchParams({ type: activeType })
      if (selectedProjectId) {
        params.set("projectId", selectedProjectId)
      }
      const res = await fetch(`/api/knowledge?${params}`)
      if (res.ok) {
        const data = await res.json()
        setEntries(data.entries)
      }
    } catch (error) {
      console.error("Failed to fetch knowledge:", error)
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!formTitle.trim()) return

    setSubmitting(true)
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: selectedProjectId || undefined,
          entryType: activeType,
          title: formTitle,
          content: { description: formContent },
          tags: formTags.split(",").map((t) => t.trim()).filter(Boolean),
        }),
      })

      if (res.ok) {
        setDialogOpen(false)
        setFormTitle("")
        setFormContent("")
        setFormTags("")
        fetchEntries()
      }
    } catch (error) {
      console.error("Failed to create entry:", error)
    } finally {
      setSubmitting(false)
    }
  }

  // AI 自动生成知识库
  // generateAll: true = 生成全部5种类型, false = 只生成当前tab类型
  async function handleAiGenerate(generateAll: boolean = true) {
    if (!selectedProjectId) {
      toast.error("请先选择一个项目")
      return
    }

    const project = projects.find(p => p.id === selectedProjectId)
    if (!project) return

    setAiGenerating(true)

    // 获取要生成的类型列表
    const typesToGenerate = generateAll
      ? entryTypes.map(t => t.value)
      : [activeType]

    const total = typesToGenerate.length
    let successCount = 0
    let failCount = 0

    // 逐个生成每种类型
    for (let i = 0; i < typesToGenerate.length; i++) {
      const type = typesToGenerate[i]
      const typeLabel = entryTypes.find(t => t.value === type)?.label || type

      toast.loading(`正在生成 ${typeLabel} (${i + 1}/${total})...`, { id: "ai-generate" })

      try {
        console.log(`[Knowledge] Generating ${type} (${i + 1}/${total})...`)

        const res = await fetch("/api/knowledge/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: selectedProjectId,
            projectTitle: project.title,
            projectDescription: project.description,
            projectGenre: project.genre,
            entryType: type, // 只生成单个类型
          }),
        })

        if (res.ok) {
          successCount++
          console.log(`[Knowledge] ${type} generated successfully`)
        } else {
          failCount++
          const data = await res.json()
          console.error(`[Knowledge] ${type} failed:`, data.message)
        }
      } catch (error) {
        failCount++
        console.error(`[Knowledge] ${type} error:`, error)
      }

      // 每次生成后刷新列表
      fetchEntries()
    }

    // 显示最终结果
    if (failCount === 0) {
      toast.success(`AI生成完成！成功生成 ${successCount} 个知识库`, { id: "ai-generate" })
    } else if (successCount > 0) {
      toast.warning(`生成完成，成功 ${successCount} 个，失败 ${failCount} 个`, { id: "ai-generate" })
    } else {
      toast.error("AI生成失败，请稍后重试", { id: "ai-generate" })
    }

    setAiGenerating(false)
  }

  const filteredEntries = entries.filter(
    (entry) =>
      entry.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.tags?.some((tag) =>
        tag.toLowerCase().includes(searchQuery.toLowerCase())
      )
  )

  const selectedProject = projects.find(p => p.id === selectedProjectId)

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b">
        <div className="container flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-4">
            {selectedProjectId && (
              <Link href={`/projects/${selectedProjectId}`} className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-5 w-5" />
              </Link>
            )}
            <Link href="/dashboard" className="flex items-center gap-2">
              <PenTool className="h-6 w-6" />
              <span className="text-xl font-bold">AI小说创作能手</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            {selectedProjectId ? (
              <Link href={`/projects/${selectedProjectId}`}>
                <Button variant="ghost">返回项目</Button>
              </Link>
            ) : (
              <Link href="/dashboard">
                <Button variant="ghost">返回仪表盘</Button>
              </Link>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="container px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            {selectedProjectId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push(`/projects/${selectedProjectId}`)}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                返回项目
              </Button>
            )}
            <div>
              <h1 className="text-3xl font-bold">知识库</h1>
              <p className="text-muted-foreground mt-1">
                管理人物、世界观、剧情设定
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {selectedProjectId && (
              <Button
                variant="outline"
                onClick={() => handleAiGenerate(true)}
                disabled={aiGenerating}
              >
                {aiGenerating ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-2" />
                )}
                AI一键生成全部
              </Button>
            )}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger
                nativeButton={false}
                render={<span className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 bg-primary text-primary-foreground shadow hover:bg-primary/90 h-9 px-4 py-2 cursor-pointer" />}
              >
                <Plus className="h-4 w-4 mr-2" />
                添加条目
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>添加{entryTypes.find((t) => t.value === activeType)?.label}</DialogTitle>
                  <DialogDescription>填写详细信息</DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit}>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label htmlFor="title">标题</Label>
                      <Input
                        id="title"
                        value={formTitle}
                        onChange={(e) => setFormTitle(e.target.value)}
                        placeholder="输入标题"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="content">内容</Label>
                      <Textarea
                        id="content"
                        value={formContent}
                        onChange={(e) => setFormContent(e.target.value)}
                        placeholder="详细描述"
                        rows={5}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="tags">标签（逗号分隔）</Label>
                      <Input
                        id="tags"
                        value={formTags}
                        onChange={(e) => setFormTags(e.target.value)}
                        placeholder="主角, 男主, 热血"
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                      取消
                    </Button>
                    <Button type="submit" disabled={submitting}>
                      {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                      保存
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Project Selector */}
        <div className="mb-6">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-muted-foreground" />
              <span className="text-sm font-medium">选择项目:</span>
            </div>
            <Select
              value={selectedProjectId || "__none__"}
              onValueChange={(value) => setSelectedProjectId(value === "__none__" ? "" : (value || ""))}
              disabled={projectsLoading}
            >
              <SelectTrigger className="w-[280px]">
                <SelectValue>
                  {selectedProjectId && projects.length > 0
                    ? projects.find(p => p.id === selectedProjectId)?.title
                    : (projectsLoading ? "加载中..." : "选择一个项目")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">
                  {projectsLoading ? "加载中..." : "选择一个项目"}
                </SelectItem>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedProject && (
              <Badge variant="secondary">{selectedProject.genre || "未分类"}</Badge>
            )}
          </div>
          {!selectedProjectId && projects.length === 0 && !projectsLoading && (
            <p className="text-sm text-muted-foreground mt-2">
              您还没有创建任何项目，请先<Link href="/projects" className="text-primary hover:underline">创建项目</Link>
            </p>
          )}
        </div>

        {/* Tabs */}
        <Tabs value={activeType} onValueChange={(value) => setActiveType(value || "character")}>
          <TabsList>
            {entryTypes.map((type) => {
              const Icon = type.icon
              return (
                <TabsTrigger key={type.value} value={type.value}>
                  <Icon className="h-4 w-4 mr-2" />
                  {type.label}
                </TabsTrigger>
              )
            })}
          </TabsList>

          <TabsContent value={activeType}>
            {/* Search */}
            <div className="mb-6">
              <div className="relative">
                <Input
                  className="pr-10"
                  placeholder="搜索..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              </div>
            </div>

            {/* Entries */}
            {loading ? (
              <div className="text-center py-12">
                <Loader2 className="h-8 w-8 mx-auto animate-spin text-muted-foreground" />
              </div>
            ) : !selectedProjectId ? (
              <Card className="border-dashed">
                <CardContent className="py-12 text-center">
                  <FolderOpen className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-50" />
                  <p className="text-muted-foreground">请先选择一个项目</p>
                  <p className="text-sm text-muted-foreground">
                    选择项目后查看和管理该项目的知识库
                  </p>
                </CardContent>
              </Card>
            ) : filteredEntries.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground">暂无内容</p>
                  <p className="text-sm text-muted-foreground mb-4">
                    点击"AI一键生成"自动创建，或手动"添加条目"
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <Button variant="outline" onClick={() => handleAiGenerate(false)} disabled={aiGenerating}>
                      {aiGenerating ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4 mr-2" />
                      )}
                      AI生成{entryTypes.find(t => t.value === activeType)?.label}
                    </Button>
                    <Button onClick={() => setDialogOpen(true)}>
                      <Plus className="h-4 w-4 mr-2" />
                      添加条目
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredEntries.map((entry) => (
                  <Card
                    key={entry.id}
                    className="hover:border-primary transition-colors cursor-pointer"
                    onClick={() => {
                      setSelectedEntry(entry)
                      setViewDialogOpen(true)
                    }}
                  >
                    <CardHeader>
                      <CardTitle className="text-lg">{entry.title}</CardTitle>
                      <CardDescription>
                        {new Date(entry.createdAt).toLocaleDateString()}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-muted-foreground line-clamp-3">
                        {entry.content?.description || "暂无描述"}
                      </p>
                      {entry.tags?.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-3">
                          {entry.tags.map((tag) => (
                            <Badge key={tag} variant="secondary">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* 查看详情弹窗 */}
        <Dialog open={viewDialogOpen} onOpenChange={setViewDialogOpen}>
          <DialogContent className="max-w-[800px] h-[60vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{selectedEntry?.title}</DialogTitle>
              <DialogDescription>
                {selectedEntry && new Date(selectedEntry.createdAt).toLocaleDateString()}
              </DialogDescription>
            </DialogHeader>
            <div className="py-4">
              {selectedEntry?.tags && selectedEntry.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {selectedEntry.tags.map((tag) => (
                    <Badge key={tag} variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="markdown-body">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ children }) => <h1 className="text-2xl font-bold mt-6 mb-3 pb-2 border-b">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-xl font-bold mt-5 mb-2 pb-1 border-b">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-lg font-semibold mt-4 mb-2">{children}</h3>,
                    h4: ({ children }) => <h4 className="text-base font-semibold mt-3 mb-1">{children}</h4>,
                    p: ({ children }) => <p className="mb-3 leading-7">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc pl-6 mb-3">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal pl-6 mb-3">{children}</ol>,
                    li: ({ children }) => <li className="mb-1">{children}</li>,
                    blockquote: ({ children }) => <blockquote className="border-l-4 border-primary pl-4 italic opacity-80 mb-3">{children}</blockquote>,
                    code: ({ className, children, ...props }) => {
                      const isInline = !className
                      return isInline ? (
                        <code className="bg-muted px-1.5 py-0.5 rounded text-sm font-mono" {...props}>{children}</code>
                      ) : (
                        <code className="block bg-muted p-3 rounded-lg text-sm font-mono overflow-x-auto" {...props}>{children}</code>
                      )
                    },
                    strong: ({ children }) => <strong className="font-bold">{children}</strong>,
                    em: ({ children }) => <em className="italic">{children}</em>,
                    hr: () => <hr className="border-t my-6" />,
                    a: ({ href, children }) => <a href={href} className="text-primary underline hover:opacity-80">{children}</a>,
                  }}
                >
                  {selectedEntry?.content?.description || "暂无内容"}
                </ReactMarkdown>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  )
}

export default function KnowledgePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    }>
      <KnowledgePageContent />
    </Suspense>
  )
}
