package com.mediaplayer.core.catalog

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot

@Entity(
  tableName = "catalog_items",
  primaryKeys = ["scope", "kind", "itemId"],
  indices = [Index(value = ["scope", "kind", "categoryId", "position"])],
)
data class CatalogItemEntity(
  val scope: String,
  val kind: String,
  val itemId: String,
  val categoryId: String?,
  val position: Int,
  val title: String,
  val streamUrl: String?,
  val logoUrl: String?,
  val description: String?,
  val year: String?,
)

@Entity(
  tableName = "catalog_categories",
  primaryKeys = ["scope", "kind", "categoryId"],
  indices = [Index(value = ["scope", "kind", "position"])],
)
data class CatalogCategoryEntity(
  val scope: String,
  val kind: String,
  val categoryId: String,
  val position: Int,
  val name: String,
  val itemCount: Int?,
)

@Entity(tableName = "catalog_metadata")
data class CatalogMetadataEntity(
  @PrimaryKey val scope: String,
  val provider: String,
  val fetchedAt: String,
  val refreshedAtEpochMillis: Long,
  val etag: String? = null,
  val lastModified: String? = null,
)

@Dao
abstract class CatalogDao {
  @Insert(onConflict = OnConflictStrategy.REPLACE)
  abstract fun putItems(items: List<CatalogItemEntity>)

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  abstract fun putCategories(categories: List<CatalogCategoryEntity>)

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  abstract fun putMetadata(metadata: CatalogMetadataEntity)

  @Query("DELETE FROM catalog_items WHERE scope = :scope")
  abstract fun deleteItems(scope: String)

  @Query("DELETE FROM catalog_categories WHERE scope = :scope")
  abstract fun deleteCategories(scope: String)

  @Query("DELETE FROM catalog_metadata WHERE scope = :scope")
  abstract fun deleteMetadata(scope: String)

  @Query("DELETE FROM catalog_items WHERE scope LIKE :prefix || '%'")
  abstract fun deleteItemScopesWithPrefix(prefix: String)

  @Query("UPDATE catalog_items SET scope = :targetScope WHERE scope = :sourceScope")
  abstract fun moveItems(sourceScope: String, targetScope: String)

  @Query("SELECT * FROM catalog_metadata WHERE scope = :scope")
  abstract fun metadata(scope: String): CatalogMetadataEntity?

  @Query("SELECT * FROM catalog_categories WHERE scope = :scope AND kind = :kind ORDER BY position LIMIT :limit OFFSET :offset")
  abstract fun categories(scope: String, kind: String, offset: Int, limit: Int): List<CatalogCategoryEntity>

  @Query("SELECT * FROM catalog_categories WHERE scope = :scope ORDER BY kind, position")
  abstract fun allCategories(scope: String): List<CatalogCategoryEntity>

  @Query("SELECT * FROM catalog_items WHERE scope = :scope AND kind = :kind AND (:categoryId IS NULL OR categoryId = :categoryId) ORDER BY position LIMIT :limit OFFSET :offset")
  abstract fun page(scope: String, kind: String, categoryId: String?, offset: Int, limit: Int): List<CatalogItemEntity>

  @Query("SELECT COUNT(*) FROM catalog_items WHERE scope = :scope AND kind = :kind AND (:categoryId IS NULL OR categoryId = :categoryId)")
  abstract fun itemCount(scope: String, kind: String, categoryId: String?): Int

  @Transaction
  open fun replace(scope: String, snapshot: CatalogSnapshot) {
    deleteItems(scope)
    deleteCategories(scope)
    putCategories(snapshot.categories.mapIndexed { index, value -> value.toEntity(scope, index) })
    snapshot.items.chunked(INSERT_CHUNK_SIZE).forEachIndexed { chunk, values ->
      putItems(values.mapIndexed { index, value -> value.toEntity(scope, chunk * INSERT_CHUNK_SIZE + index) })
    }
    putMetadata(CatalogMetadataEntity(scope, snapshot.provider, snapshot.fetchedAt, System.currentTimeMillis()))
  }

  @Transaction
  open fun replaceIndex(scope: String, snapshot: CatalogSnapshot) {
    deleteCategories(scope)
    putCategories(snapshot.categories.mapIndexed { index, value -> value.toEntity(scope, index) })
    putMetadata(CatalogMetadataEntity(scope, snapshot.provider, snapshot.fetchedAt, System.currentTimeMillis()))
  }

  @Transaction
  open fun putPage(scope: String, snapshot: CatalogSnapshot) {
    putItems(snapshot.items.mapIndexed { index, value -> value.toEntity(scope, snapshot.offset + index) })
    putMetadata(CatalogMetadataEntity(scope, snapshot.provider, snapshot.fetchedAt, System.currentTimeMillis()))
  }

  fun appendItems(scope: String, offset: Int, items: List<CatalogItem>) {
    putItems(items.mapIndexed { index, value -> value.toEntity(scope, offset + index) })
  }

  @Transaction
  open fun promoteItems(sourceScope: String, targetScope: String, snapshot: CatalogSnapshot) {
    deleteItems(targetScope)
    deleteCategories(targetScope)
    deleteMetadata(targetScope)
    moveItems(sourceScope, targetScope)
    putCategories(snapshot.categories.mapIndexed { index, value -> value.toEntity(targetScope, index) })
    putMetadata(CatalogMetadataEntity(targetScope, snapshot.provider, snapshot.fetchedAt, System.currentTimeMillis()))
  }

  companion object { private const val INSERT_CHUNK_SIZE = 500 }
}

@Database(
  entities = [CatalogItemEntity::class, CatalogCategoryEntity::class, CatalogMetadataEntity::class],
  version = 2,
  exportSchema = true,
)
abstract class CatalogDatabase : RoomDatabase() {
  abstract fun catalogDao(): CatalogDao

  companion object {
    @Volatile private var instance: CatalogDatabase? = null
    fun get(context: Context): CatalogDatabase = instance ?: synchronized(this) {
      instance ?: Room.databaseBuilder(context.applicationContext, CatalogDatabase::class.java, "catalog-cache.db")
        .addMigrations(MIGRATION_1_2)
        .build().also { instance = it }
    }

    private val MIGRATION_1_2 = object : Migration(1, 2) {
      override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE catalog_metadata ADD COLUMN etag TEXT")
        db.execSQL("ALTER TABLE catalog_metadata ADD COLUMN lastModified TEXT")
      }
    }
  }
}

private fun CatalogItem.toEntity(scope: String, position: Int) = CatalogItemEntity(
  scope, kind, id, categoryId, position, title, streamUrl, logoUrl, description, year,
)

private fun CatalogCategory.toEntity(scope: String, position: Int) = CatalogCategoryEntity(
  scope, kind, id, position, name, itemCount,
)
