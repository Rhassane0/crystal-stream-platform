package com.mediaplayer.core.catalog

import android.content.Context
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.IptvPreviewRequest
import com.mediaplayer.core.network.M3uResponseMetadata
import com.mediaplayer.core.network.M3uValidators
import java.security.MessageDigest
import java.util.UUID

class CatalogCache(context: Context) {
  private val dao = CatalogDatabase.get(context).catalogDao()

  fun replace(scope: String, snapshot: CatalogSnapshot) =
    if (snapshot.items.isEmpty()) dao.replaceIndex(scope, snapshot) else dao.replace(scope, snapshot)

  fun putPage(scope: String, snapshot: CatalogSnapshot) = dao.putPage(scope, snapshot)

  fun page(scope: String, kind: String, categoryId: String?, offset: Int, limit: Int): CatalogSnapshot? {
    val metadata = dao.metadata(scope) ?: return null
    val total = dao.itemCount(scope, kind, categoryId)
    val items = dao.page(scope, kind, categoryId, offset, limit).map {
      CatalogItem(it.itemId, it.title, it.kind, it.categoryId, it.streamUrl, it.logoUrl, it.description, it.year)
    }
    return CatalogSnapshot(
      provider = metadata.provider,
      fetchedAt = metadata.fetchedAt,
      categories = dao.allCategories(scope).map { CatalogCategory(it.categoryId, it.name, it.kind, it.itemCount) },
      items = items,
      offset = offset,
      limit = limit,
      total = total,
      hasMore = offset + items.size < total,
    )
  }

  fun initial(scope: String, itemsPerKind: Int = 150): CatalogSnapshot? {
    val metadata = dao.metadata(scope) ?: return null
    val categories = dao.allCategories(scope).map { CatalogCategory(it.categoryId, it.name, it.kind, it.itemCount) }
    val items = listOf("live", "vod", "series").flatMap { kind ->
      dao.page(scope, kind, null, 0, itemsPerKind).map {
        CatalogItem(it.itemId, it.title, it.kind, it.categoryId, it.streamUrl, it.logoUrl, it.description, it.year)
      }
    }
    return CatalogSnapshot(
      provider = metadata.provider,
      fetchedAt = metadata.fetchedAt,
      categories = categories,
      items = items,
      offset = 0,
      limit = items.size,
      total = listOf("live", "vod", "series").sumOf { dao.itemCount(scope, it, null) },
      hasMore = true,
    )
  }

  /**
   * Small first-paint snapshot. Keep the bridge/Compose payload bounded even
   * when a provider exposes hundreds of packages and thousands of titles.
   */
  fun home(scope: String, itemsPerKind: Int = 24, categoriesPerKind: Int = 12): CatalogSnapshot? {
    val metadata = dao.metadata(scope) ?: return null
    val kinds = listOf("live", "vod", "series")
    val categories = kinds.flatMap { kind ->
      dao.categories(scope, kind, 0, categoriesPerKind).map {
        CatalogCategory(it.categoryId, it.name, it.kind, it.itemCount)
      }
    }
    val items = kinds.flatMap { kind ->
      dao.page(scope, kind, null, 0, itemsPerKind).map {
        CatalogItem(it.itemId, it.title, it.kind, it.categoryId, it.streamUrl, it.logoUrl, it.description, it.year)
      }
    }
    return CatalogSnapshot(
      provider = metadata.provider,
      fetchedAt = metadata.fetchedAt,
      categories = categories,
      items = items,
      offset = 0,
      limit = items.size,
      total = kinds.sumOf { dao.itemCount(scope, it, null) },
      hasMore = true,
    )
  }

  fun isFresh(scope: String, maxAgeMillis: Long): Boolean =
    dao.metadata(scope)?.refreshedAtEpochMillis?.let { System.currentTimeMillis() - it <= maxAgeMillis } == true

  fun validators(scope: String): M3uValidators? = dao.metadata(scope)?.let {
    M3uValidators(it.etag, it.lastModified).takeIf { value -> value.etag != null || value.lastModified != null }
  }

  fun updateValidators(scope: String, value: M3uResponseMetadata) {
    val current = dao.metadata(scope) ?: return
    dao.putMetadata(current.copy(etag = value.etag, lastModified = value.lastModified))
  }

  fun beginStreamingReplace(scope: String): StreamingReplace {
    val prefix = "$scope:incoming:"
    dao.deleteItemScopesWithPrefix(prefix)
    return StreamingReplace(dao, scope, prefix + UUID.randomUUID())
  }

  companion object {
    fun scopeFor(request: IptvPreviewRequest): String {
      val identity = listOf(request.type, request.host, request.username, request.url).joinToString("\u0000")
      val digest = MessageDigest.getInstance("SHA-256").digest(identity.toByteArray())
      return "personal:" + digest.take(16).joinToString("") { "%02x".format(it.toInt() and 0xff) }
    }
  }
}

class StreamingReplace internal constructor(
  private val dao: CatalogDao,
  private val targetScope: String,
  private val stagingScope: String,
) {
  private var position = 0
  private var completed = false

  fun append(items: List<CatalogItem>) {
    check(!completed)
    if (items.isEmpty()) return
    dao.appendItems(stagingScope, position, items)
    position += items.size
  }

  fun commit(snapshot: CatalogSnapshot) {
    check(!completed)
    dao.promoteItems(stagingScope, targetScope, snapshot)
    completed = true
  }

  fun abort() {
    if (!completed) dao.deleteItems(stagingScope)
    completed = true
  }
}
