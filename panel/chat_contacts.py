"""Private chat discovery: exact mobile lookup and the caller's existing peers."""
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.throttling import UserRateThrottle

from accounts.models import AccountPreferences
from accounts.validators import validate_iranian_mobile
from .models import ChatBlock, DirectConversation


class ChatStartThrottle(UserRateThrottle):
    scope = 'chat_phone_discovery'
    rate = '20/min'


def saved_chat_peers(user):
    chats = DirectConversation.objects.filter(Q(user1=user) | Q(user2=user)).order_by()
    return available_chat_peers(user).filter(
        Q(pk__in=chats.values('user1_id')) | Q(pk__in=chats.values('user2_id')),
    )


def available_chat_peers(user):
    User = get_user_model()
    return User.objects.filter(is_active=True, account_status=User.AccountStatus.ACTIVE).exclude(
        pk=user.pk,
    ).exclude(pk__in=ChatBlock.objects.filter(blocker=user).values('blocked_id')).exclude(
        pk__in=ChatBlock.objects.filter(blocked=user).values('blocker_id'),
    )


def peer_by_phone(user, value):
    if not isinstance(value, str) or len(value) > 32:
        raise ValidationError({'phone': 'شماره موبایل کامل مخاطب را وارد کنید.'})
    try:
        phone = validate_iranian_mobile(value)
    except DjangoValidationError:
        raise ValidationError({'phone': 'شماره موبایل معتبر و کامل وارد کنید.'})
    if phone == user.phone:
        raise ValidationError({'phone': 'گفتگو با خودتان مجاز نیست.'})
    peer = available_chat_peers(user).filter(phone=phone).first()
    unavailable = 'مخاطبی با این شماره برای شروع گفتگو در دسترس نیست.'
    if peer is None:
        raise NotFound(unavailable)
    known = saved_chat_peers(user).filter(pk=peer.pk).exists()
    privacy = AccountPreferences.objects.filter(user=peer).values_list('privacy', flat=True).first() or {}
    if not known and (privacy.get('listed_in_contacts') is False or privacy.get('allow_new_conversations') is False):
        raise NotFound(unavailable)
    return peer


def chat_peer_data(peer, request):
    return {
        'id': peer.pk, 'full_name': peer.full_name or f'کاربر #{peer.pk}', 'role': peer.role,
        'avatar': request.build_absolute_uri(peer.avatar.url) if peer.avatar else None,
    }
