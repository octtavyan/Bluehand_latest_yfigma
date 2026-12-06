import React, { useMemo, useState, useEffect } from 'react';
import { useParams, Link } from 'react-router';
import { Calendar, ArrowLeft } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { processBlogContentForDisplay } from '../utils/formatBlogContent';
import { blogPostsService } from '../lib/supabaseDataService';
import type { BlogPost } from '../context/AdminContext';
import { useSeo } from '../hooks/useSeo';
import { absoluteUrl, breadcrumbLd, stripHtml } from '../lib/seo';
import { SITE_NAME, SITE_URL } from '../lib/siteConfig';

export const BlogPostPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { blogPosts } = useAdmin();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [loading, setLoading] = useState(true);

  // Load full blog post with content from database
  useEffect(() => {
    const loadFullPost = async () => {
      if (!slug) {
        setLoading(false);
        return;
      }

      setLoading(true);
      
      try {
        const fullPost = await blogPostsService.getBySlug(slug);
        
        if (fullPost && fullPost.isPublished) {
          setPost(fullPost);
        } else {
          setPost(null);
        }
      } catch (error) {
        console.error('❌ Error loading blog post:', error);
        setPost(null);
      } finally {
        setLoading(false);
      }
    };

    loadFullPost();
  }, [slug]);

  // Get related posts (other published posts excluding the current one)
  // Must be defined before any conditional returns
  const relatedPosts = useMemo(() => {
    if (!post) return [];
    return blogPosts
      .filter(p => p.id !== post.id && p.isPublished)
      .slice(0, 2);
  }, [blogPosts, post]);

  // Format the content - if already has HTML, use it, otherwise auto-format
  // Must be defined before any conditional returns
  const formattedContent = useMemo(() => {
    if (!post || !post.content) return '';
    return post.content.includes('<p>') || post.content.includes('<h2>') || post.content.includes('<h3>')
      ? post.content // Already formatted with rich text editor
      : processBlogContentForDisplay(post.content); // Legacy content - auto-format
  }, [post]);

  useSeo(
    post
      ? {
          title: post.title,
          description: post.excerpt || stripHtml(post.content),
          path: `/blog/${post.slug}`,
          image: post.image || undefined,
          type: 'article',
          publishedTime: post.publishDate || post.createdAt || undefined,
          modifiedTime: post.updatedAt || post.publishDate || undefined,
          jsonLd: [
            {
              '@context': 'https://schema.org',
              '@type': 'BlogPosting',
              headline: post.title,
              description: post.excerpt || stripHtml(post.content).slice(0, 200),
              image: post.image ? [absoluteUrl(post.image)] : undefined,
              datePublished: post.publishDate || post.createdAt || undefined,
              dateModified: post.updatedAt || post.publishDate || undefined,
              articleSection: post.category || undefined,
              inLanguage: 'ro-RO',
              author: { '@type': 'Person', name: post.author || SITE_NAME },
              publisher: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: SITE_NAME },
              mainEntityOfPage: absoluteUrl(`/blog/${post.slug}`),
            },
            breadcrumbLd([
              { name: 'Acasă', path: '/' },
              { name: 'Blog', path: '/blog' },
              { name: post.title, path: `/blog/${post.slug}` },
            ]),
          ],
        }
      : { title: loading ? 'Blog' : 'Articol negăsit', path: `/blog/${slug ?? ''}`, noindex: !loading }
  );

  // NOW we can have conditional returns AFTER all hooks are defined
  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAF8] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#6994FF] mx-auto mb-4"></div>
          <p className="text-gray-600">Se încarcă articolul...</p>
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="min-h-screen bg-[#FAFAF8] flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-gray-900 mb-4">Articolul nu a fost găsit</h2>
          <Link to="/blog" className="text-yellow-600 hover:text-yellow-700">
            ← Înapoi la Blog
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Link
          to="/blog"
          className="inline-flex items-center space-x-2 text-gray-600 hover:text-gray-900 mb-8 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Înapoi la Blog</span>
        </Link>

        <article>
          <header className="mb-12">
            <div className="flex items-center space-x-2 text-gray-600 text-sm mb-6">
              <Calendar className="w-4 h-4" />
              <time>
                {new Date(post.publishDate).toLocaleDateString('ro-RO', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </time>
            </div>

            <h1 className="text-3xl md:text-4xl lg:text-5xl text-gray-900 mb-8 leading-tight">
              {post.title}
            </h1>

            <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden mb-8">
              <img src={post.image} alt={post.title} loading="lazy" className="w-full h-full object-cover" />
            </div>
          </header>

          <div className="prose prose-lg max-w-none">
            {/* Excerpt/Introduction */}
            <p className="text-xl text-gray-700 leading-relaxed mb-8 font-medium">
              {post.excerpt}
            </p>

            {/* Main Content - formatted with better readability */}
            <div 
              className="text-gray-700 leading-relaxed space-y-6
                [&>p]:mb-6 [&>p]:text-lg [&>p]:leading-relaxed [&>p]:font-normal
                [&>h2]:text-2xl [&>h2]:text-gray-900 [&>h2]:mt-12 [&>h2]:mb-4 [&>h2]:font-semibold
                [&>h3]:text-xl [&>h3]:text-gray-900 [&>h3]:mt-8 [&>h3]:mb-3 [&>h3]:font-semibold
                [&>h4]:text-lg [&>h4]:text-gray-900 [&>h4]:mt-6 [&>h4]:mb-2 [&>h4]:font-semibold
                [&>ul]:list-disc [&>ul]:pl-6 [&>ul]:mb-6 [&>ul]:space-y-2 [&>ul]:text-base
                [&>ol]:list-decimal [&>ol]:pl-6 [&>ol]:mb-6 [&>ol]:space-y-2 [&>ol]:text-base
                [&>blockquote]:border-l-4 [&>blockquote]:border-[#6994FF] [&>blockquote]:pl-4 [&>blockquote]:italic [&>blockquote]:my-6 [&>blockquote]:text-gray-600
                [&>img]:rounded-lg [&>img]:my-8 [&>img]:w-full
                [&>a]:text-[#6994FF] [&>a]:underline [&>a]:hover:text-[#5078E6]
                [&>strong]:font-semibold [&>strong]:text-gray-900
                [&>em]:italic
                [&_li]:text-base [&_li]:leading-relaxed
                font-inter"
              style={{ fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "Roboto", sans-serif' }}
              dangerouslySetInnerHTML={{ __html: formattedContent }}
            />
          </div>
        </article>

        {relatedPosts.length > 0 && (
          <div className="mt-12 pt-8 border-t border-gray-200">
            <h3 className="text-gray-900 mb-6">Articole Similare</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {relatedPosts.map(relatedPost => (
                <Link
                  key={relatedPost.id}
                  to={`/blog/${relatedPost.slug}`}
                  className="group"
                >
                  <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden mb-3">
                    <img
                      src={relatedPost.image}
                      alt={relatedPost.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <h4 className="text-gray-900 group-hover:text-yellow-600 transition-colors">
                    {relatedPost.title}
                  </h4>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};