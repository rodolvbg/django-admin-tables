"""RowLinksMixin: each whole row a link, on the changelist and in inlines."""

import json
import re
from unittest import mock

from django.contrib import admin
from django.contrib.auth.models import Permission, User
from django.test import RequestFactory, TestCase
from django.urls import reverse
from gallery.admin import ImageAdmin, ImageTabularInline
from gallery.models import Album, Image

from django_admin_tables import RowLinksMixin


def change(image):
    return reverse("admin:gallery_image_change", args=[image.pk])


def data(html, pattern):
    match = re.search(pattern, html, re.S)
    return json.loads(match.group(1)) if match else None


def changelist_links(html):
    return data(
        html,
        r'<script id="django-admin-tables-row-links" type="application/json">'
        r"(.*?)</script>",
    )


def inline_links(html):
    return data(
        html,
        r'<script class="django-admin-tables-row-links" '
        r'type="application/json">(.*?)</script>',
    )


class TestRowLinks(TestCase):
    """The example: ImageAdmin's changelist, and AlbumAdmin's image inline."""

    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_superuser("admin", "admin@example.com", "pw")
        cls.album = Album.objects.create(title="Winter")
        cls.images = [
            Image.objects.create(album=cls.album, title=title)
            for title in ("A cabin", "B lake")
        ]

    def setUp(self):
        self.client.force_login(self.user)

    def test_the_changelist_links_its_rows_in_their_order(self):
        url = reverse("admin:gallery_image_changelist") + "?o=1"
        html = self.client.get(url).content.decode()
        assert changelist_links(html) == {
            "links": [change(image) for image in self.images]
        }
        assert "django_admin_tables/row-links.js" in html
        assert "django_admin_tables/row-links.css" in html

    def test_not_in_a_popup(self):
        url = reverse("admin:gallery_image_changelist") + "?_popup=1"
        assert changelist_links(self.client.get(url).content.decode()) is None

    def test_an_inline_links_its_saved_rows_by_their_pk_input(self):
        url = reverse("admin:gallery_album_change", args=[self.album.pk])
        html = self.client.get(url).content.decode()
        links = inline_links(html)["links"]
        assert sorted(links.values()) == sorted(change(i) for i in self.images)
        for name in links:
            # The row's own input: its primary key.
            assert re.search(rf'<input[^>]*name="{name}"', html)
            assert name.endswith("-id")

    def test_an_inline_not_in_a_popup(self):
        url = reverse("admin:gallery_album_change", args=[self.album.pk])
        html = self.client.get(url + "?_popup=1").content.decode()
        assert inline_links(html) is None

    def test_none_for_who_may_not_see_them(self):
        # May change albums, not see images: no rows to link.
        staff = User.objects.create_user("staff", password="pw", is_staff=True)
        staff.user_permissions.add(
            *Permission.objects.filter(codename__in=["view_album", "view_image"])
        )
        self.client.force_login(staff)
        html = self.client.get(reverse("admin:gallery_image_changelist")).content
        assert changelist_links(html.decode())["links"][0].endswith("/change/")

        request = RequestFactory().get("/")
        request.user = User.objects.create_user("nobody", is_staff=True)
        model_admin = ImageAdmin(Image, admin.site)
        assert model_admin.get_row_link(request, self.images[0]) is None


class TestOptions(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_superuser("admin", "admin@example.com", "pw")
        cls.album = Album.objects.create(title="Winter")
        cls.image = Image.objects.create(album=cls.album, title="Cabin")

    def request(self):
        request = RequestFactory().get("/")
        request.user = self.user
        return request

    def test_off_by_default(self):
        class Admin(RowLinksMixin, admin.ModelAdmin):
            pass

        model_admin = Admin(Image, admin.site)
        assert not model_admin.uses_row_links
        assert "row-links.js" not in str(model_admin.media)

    def test_unfolds_colors_with_unfold(self):
        class Admin(RowLinksMixin, admin.ModelAdmin):
            row_link = True

        media = str(Admin(Image, admin.site).media)
        assert "row-links.css" in media
        assert "row-links-unfold.css" not in media
        with mock.patch(
            "django_admin_tables.row_links.apps.is_installed", return_value=True
        ):
            assert "row-links-unfold.css" in str(Admin(Image, admin.site).media)

    def test_its_own_link(self):
        class Admin(RowLinksMixin, admin.ModelAdmin):
            def get_row_link(self, request, obj):
                return f"/images/{obj.pk}/" if obj.title != "Cabin" else None

        model_admin = Admin(Image, admin.site)
        assert model_admin.uses_row_links
        assert "row-links.js" in str(model_admin.media)

    def test_none_for_a_model_or_url_the_site_hasnt(self):
        class Admin(RowLinksMixin, admin.ModelAdmin):
            row_link = True

        empty = admin.AdminSite(name="empty")
        assert Admin(Image, empty).get_row_link(self.request(), self.image) is None
        elsewhere = admin.AdminSite(name="elsewhere")  # Registered, no URLs.
        elsewhere.register(Image, admin.ModelAdmin)
        assert Admin(Image, elsewhere).get_row_link(self.request(), self.image) is None

    def test_no_link_at_all_no_data(self):
        class Admin(RowLinksMixin, admin.ModelAdmin):
            def get_row_link(self, request, obj):
                return None

        model_admin = Admin(Image, admin.site)
        cl = type("ChangeList", (), {"result_list": [self.image]})()
        assert "row_links" not in model_admin.get_changelist_extras(self.request(), cl)

    def test_an_inline_leaves_out_its_rows_without_one(self):
        class Inline(ImageTabularInline):
            def get_row_link(self, request, obj):
                return None if obj.title == "Cabin" else f"/images/{obj.pk}/"

        Image.objects.create(album=self.album, title="Lake")
        inline = Inline(Album, admin.site)
        request = self.request()
        formset = inline.get_formset(request, self.album)(instance=self.album)
        admin_formset = type(
            "InlineAdminFormSet", (), {"formset": formset, "opts": inline}
        )()
        links = inline.inline_row_links(request, admin_formset)
        lake = Image.objects.get(title="Lake")
        assert list(links.values()) == [f"/images/{lake.pk}/"]
