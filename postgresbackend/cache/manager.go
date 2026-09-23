package cache

import (
	"crypto/md5"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"ticpin-backend/models"
)

type CacheManager struct {
	cache *TTLCache
}

func NewCacheManager() *CacheManager {
	return &CacheManager{cache: GlobalCache}
}

func (cm *CacheManager) SetEntity(entityType, id string, data interface{}, ttl time.Duration) {
	key := fmt.Sprintf("%s:%s", entityType, id)
	cm.cache.Set(key, data, ttl)
}

func (cm *CacheManager) GetEntity(entityType, id string) (interface{}, bool) {
	key := fmt.Sprintf("%s:%s", entityType, id)
	return cm.cache.Get(key)
}

func (cm *CacheManager) DeleteEntity(entityType, id string) {
	key := fmt.Sprintf("%s:%s", entityType, id)
	cm.cache.Delete(key)
}

func (cm *CacheManager) SetList(entityType string, params []interface{}, data interface{}, ttl time.Duration) {
	key := GenerateKey("list:"+entityType, params...)
	cm.cache.Set(key, data, ttl)
}

func (cm *CacheManager) GetList(entityType string, params []interface{}) (interface{}, bool) {
	key := GenerateKey("list:"+entityType, params...)
	return cm.cache.Get(key)
}

func (cm *CacheManager) DeleteList(entityType string) {
	cm.cache.DeleteByPrefix("list:" + entityType)
}

func (cm *CacheManager) InvalidateEntityType(entityType string) {
	cm.cache.DeleteByPrefix(entityType + ":")
	cm.cache.DeleteByPrefix("list:" + entityType)

	if entityType == "offer" {
		cm.cache.DeletePattern("resp:*:event_offers:*")
		cm.cache.DeletePattern("resp:*:play_offers:*")
		cm.cache.DeletePattern("resp:*:dining_offers:*")
		cm.cache.DeletePattern("resp:*:mobile:*")
		cm.cache.DeletePattern("resp:*:offers:*")
		cm.cache.DeleteByPrefix("offer:")
		cm.cache.DeleteByPrefix("list:offer")
	}

	// Invalidate organizer overview, bookings, verifiers, gates, and attendees caches when entities change
	if entityType == "event" || entityType == "play" || entityType == "dining" {
		cm.cache.DeleteByPrefix("organizer_overview:dashboard:")
		cm.cache.DeleteByPrefix("org:")
		cm.cache.DeletePattern("resp:*:mobile:*")
	}
}

func GenerateKey(prefix string, params ...interface{}) string {
	key := prefix
	for _, param := range params {
		key += fmt.Sprintf(":%v", param)
	}

	if len(key) > 100 {
		hash := md5.Sum([]byte(key))
		key = prefix + ":" + fmt.Sprintf("%x", hash)[:8]
	}
	return key
}

func deserializeByKey(key string, data []byte) (interface{}, error) {
	if strings.HasPrefix(key, "resp:") {
		return string(data), nil
	}
	if strings.HasPrefix(key, "dining:") {
		var d models.Dining
		if err := json.Unmarshal(data, &d); err != nil {
			return nil, err
		}
		return &d, nil
	}
	if strings.HasPrefix(key, "event:") {
		var e models.Event
		if err := json.Unmarshal(data, &e); err != nil {
			return nil, err
		}
		return &e, nil
	}
	if strings.HasPrefix(key, "user:") {
		var u models.User
		if err := json.Unmarshal(data, &u); err != nil {
			return nil, err
		}
		return &u, nil
	}
	if strings.HasPrefix(key, "organizer:") {
		var op models.OrganizerProfile
		if err := json.Unmarshal(data, &op); err != nil {
			return nil, err
		}
		return &op, nil
	}
	if strings.HasPrefix(key, "play:") {
		var p models.Play
		if err := json.Unmarshal(data, &p); err != nil {
			return nil, err
		}
		return &p, nil
	}
	if strings.HasPrefix(key, "list:dining:") {
		var list []models.Dining
		if err := json.Unmarshal(data, &list); err != nil {
			return nil, err
		}
		return list, nil
	}
	if strings.HasPrefix(key, "list:event:") {
		var list []models.Event
		if err := json.Unmarshal(data, &list); err != nil {
			return nil, err
		}
		return list, nil
	}
	if strings.HasPrefix(key, "list:play:") {
		var list []models.Play
		if err := json.Unmarshal(data, &list); err != nil {
			return nil, err
		}
		return list, nil
	}

	// Default generic fallback
	var val interface{}
	if err := json.Unmarshal(data, &val); err == nil {
		return val, nil
	}
	return string(data), nil
}

const (
	TTLShort  = 10 * time.Second
	TTLMedium = 10 * time.Second
	TTLLong   = 10 * time.Second
)
