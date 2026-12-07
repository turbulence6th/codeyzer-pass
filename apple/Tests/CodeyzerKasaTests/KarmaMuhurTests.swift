@testable import CodeyzerKasa
import Foundation
import XCTest

// Uygulamanın gerçek çekirdeğiyle (src/core) üretilmiş sabit örnek: ML-KEM anahtarını duyurmuş Mac'in, ML-KEM anahtarını
// duyurmuş iPhone'a karma mühürle (ECDH P-256 ve ML-KEM-1024) yazdığı mektup ve iPhone'un kasa anahtarıyla şifreli ML-KEM
// deposu (codeyzer.mlkem-anahtari). Anahtarlar yalnızca bu test içindir.
private let iphoneKeys = ##"{"v":1,"identity":{"v":1,"name":"iPhone","platform":"ios","ecdhPublicKey":"BHr_63QwdmIjNzwIDoDNtKhKdgblAFxtKJaoYpcQPjxWK4uaFB9fb-tgESJo4bdQBFZczqzG7BAYEh1Svr461kI","ecdhPrivateKey":{"key_ops":["deriveBits"],"ext":true,"kty":"EC","x":"ev_rdDB2YiM3PAgOgM20qEp2BuUAXG0olqhilxA-PFY","y":"K4uaFB9fb-tgESJo4bdQBFZczqzG7BAYEh1Svr461kI","crv":"P-256","d":"UPmLdVqEBM6FXWo8dxn9mA7yYhbUsrwaO5qI1wcNbEg"},"signingPublicKey":"BFOh5uj5dLEXYZX12kgSL_QS5XgfI3sKrkIiH5wg93T8Wq4B3opbiORFYMNAFU0GLxetFbzI805NdwZWk9VtxOc","signingPrivateKey":{"key_ops":["sign"],"ext":true,"kty":"EC","x":"U6Hm6Pl0sRdhlfXaSBIv9BLleB8jewquQiIfnCD3dPw","y":"Wq4B3opbiORFYMNAFU0GLxetFbzI805NdwZWk9VtxOc","crv":"P-256","d":"hpnJY-VfTSem_e1gwjnUep_iuPVumPWs9p9QRkD9Xy8"}},"localKey":"X-fXNMJqtv4SkmJPm-pn-P5gghZKlf-bDJBIijuRcOw"}"##
/// Aynı iPhone'un ML-KEM-1024'ten önceki deposu (ML-KEM-768 çifti: 64 baytlık tohum, 1184 baytlık açık anahtar), aynı
/// kasa anahtarıyla şifreli: geçişte uygulama yenisini yazmadan önce uzantının görebileceği.
private let eskiKemJson = ##"{"v":1,"iv":"Bewq8l7ukTcpXsJD","ciphertext":"7TVL83n5Q_PvIc-LdJfzR0_RlggzdF6JHlPibaHJRzV_GCXEw0AHsqYGjlSqE8ayrJQvfD5AJx890WsUZGobu6UFMB1_0Mi4a-HZQiApnYVxXncY0E-rg9377uiByO_oRVmf1gHrsmiJERLys8JhZFBhGM5id-2VnrV_d2vGq8Ag5qF3GRQl1bfCXxrnZSuO4hSZKFfcnxPX0qPtTnwjCwLqKQwi_gZV2AbUAKPHsmoDgagvc2ELIGfpn0XyJt8LXToG7oIJs8EzPp_uHuKnHEL7HLbxnCNZ4bakRgA0j2Nw1a-4Wa3X3csitKLANHogBFRzxr8duE1tBMLdEcL7X1yjFb_tw8o00QY08IR9TTUn7BYVAIMSa5DzU-e-46kAh9uagg8ylOLxxfeV9nDC3OjoVekNWZOr4rDvAeWEJO342YWRLM3IyRzCxTrgeBESwGrdru2P-VBdM3aWT7XjZVfgfHap1k98KfoSjFyHOuvwRGlLGxNIkr9tQXZPELGjd963KL-agOxw-s2OJaWTG7kROnjMkZRufs5pppf4iZF-uMBXPV6Ur-8nnb_gFy6QoVZMsvC5Lg5fWVbREp_bgKHnSaXHFhNTPbqMgSKMtg_0o-OKAcGm8kohQW6QpMMCO0-xj0kIM2p7Nrc9DBUNed1wqc13yzXDSlJxstczkFTHlRK__E24vm3_32ar4Kq-02MJd2waV9gyOzmT2Ahtt2xy9XYFAtTxoRoa_K8ztoYGz50PUyDDhCZUoU2qdWTghviHtiwmhpi670bVWkB3W0oAJJuy6jsk_5_ApQX29KCA9-tVPIq2TvRgazT7SA5CsifMpkUqIkxO7DhlgwPpwYP9EInKGAqugoleCcryEYiSZ-LRfVhkN9IKKB_TS6xiuh_pVdNu3v_B4LjDbuE1Q3-Vhh1mBFTlGvdj8xegao7BvZ6Bgy6gqcntPx7oMnnYoPdbeSTNmZAtAJEviVHy8hrVLiX6c2HhawGcUyfK2vyHfVtCf-NnrrBjJLNrEHKgmJOY4muQ3q6JGxPmA3gCMAQ1ecsjvrTDozIUpojsFghGTH7CjZZz5WbC_mu674RJqf8flcJKamdT-_QF7nOThS3_xTWNAvOE5OaEVqtos2QNBYO8PY8RrJ0klsG3Ih5O4u3DpjjsNLuYGEwmh44Kf5iisfxg0jhSSRHY7gXv-Vwi3i3r_MzO54wQ8J-DKTyFdwTABPmaqfrg-moC7P2bCZjtVdRzLVh3wx9qaOAd7SK7rZljVi7n92wXEocGo5UV3ght4VHuyDL3Hc4R4kio_n1KBbCi7FgY2Nav1nte_AUQfVU-V24svjzrz1oeg9i_PCi8-QPkPq4a_z936FngPpBOjOSs1BIEhspxjHjSleu8sI3pDKM1gd8U7seFDVfe672FyS7y9f9VjBjwlwbmgh6ZJCVVo7O4yfhesnCYba-j859NWxlsz2B9ZCcwDzI_BXoktZ7EMZ1aY0TsnnCWUIUjsxm2Q7pnmYC_s8fByZiv8YRN4gUCqTsJ4OTVl-8b93MNmOAJr6DnLOQrNxNPoRYawLtH5gkETH9iOiUW5TyT2ndyV9O68Kc09ZukzdnPjPfyu43JGKDw5DBCIQeEWTyPVH6JuXcWfUjcRpLZgvLsds4cHytE46jlFvkB8rojeq-4NZjqZ7b4Vz-va3COD5xb32ECL2hA_o2oDa9bdMG_FJ0EPgwREUfJvv6SPUWgzGbtnX1JvQN1SOCiT3eJQzqjaUvOOC9Po3FX1F3Z9j8Y4Z83ehdjY3t__7dl9m_Y-zh_-kS6yaELeYJsA_QJWbjvSZrsLVpZhkyckwK90gv1KkvXxApPYiT1YnqzgbX5a71N8WmkNz3KPYoviI-x56a1lMLiezRynCM7AghKa9b-eo4auc_5zJXvTuOsUCtJc_Gj844DOl-BRH5NxnCDVAn-4x10rpNw9tnIsKiT1S4eG_7Y2N-e5hGE1GABlR_bmW8jreoq7mPRYjBXyGviFgK-FAA9UMOhP909t3209q41kcW7A4dwMvcunuT9DxJJsyyCYwIsExH04QBtqekS-7v9hVbUqSLdFpWatfv4jDXH6_mJ8TjsXzQvHObqLYeYYJapsAqza9LzOpg8RyWm5DXfl2UBSFoPYjQZEBIc44wQ_wX4xd8iDJ5w-m0ArEq0OYvgHAmrF0MoMz3ffFxFnW4W5I6GzOSp9-9BmvitQaoAy-LcECTO1uJrzC5pme8CSGfJWZ8XjTPh0u7768O4gqqf6ftAWHusD1x0N1LswVUs"}"##
private let iphoneId = "aVjzvtoNFDiuyg-7Z1Ukkg"
private let kemJson = ##"{"v":1,"iv":"8bEZPfey_LNub4F1","ciphertext":"qnms-sSwG0ZIaG_2LPJ6DuuA-EAV8IeEHIsPnbANh7l2QeWXIU0fyrctrroSTv_pGi3mSVBOph_4i_UPdmYIHH6uV_Jezmj38URc_nxfiWeSXIvU5BiXOJyemvLI3Un85W1GibBEoCv5REIpbSXywRcyvDmu-RImeuql1cjtwx2aG0omXClle9rbGfmMEzi1EKe6L1QGjSbjvA1JfqLz_BKiee96x0t2PRgWqTn3Mf23aZZKJOz_5yt8AqxXmF8Hz2i5nGRY-eoupbvplJqQUxeJUCJ14F1ZqkNVmfSo9478IthBDEi9EPDI7Q6vyZeYL1xLq3t1vQ4BV8-mxPH1tYVnbB6zxvnUi1eVnM4bdsI9EV-yNXG61sdDfBPXcoaD419J4cU8un4DvuvSlYZOxcT8N02Xu0aHkK_J1FzsMfANwyvhvmce6g6traFjN7vGJJcAZCdebshplI4eFgF8i3EGkcq6nXbcJp_e1ADEMOwtXBHVkw_dA0Kdl2gLR4tirP84PbxRPCQahW1W0hD6tjx3nKEOEkZs-xqwlg7UPJp-Outzt_eGJCu6qU4YNIDA-sbiwiLlMTKwCik1gwAbw5UfERjPv-lJws_kSdyXzCV7GINsrjNNpRmyB3vkvqCYcll0KB73sfQwRN3FHM1XFbz9sXgq_pxr74FDK-tScFZ8LHfiPI28M2yN127wpO9nBSSkz1yb5o21ToCCFhuq-w5EcQJujH2jaOzKwQk-ive9VVN3H9TCS-hNUQ9t-c_KYotJqFI5pZwevBD-_TsqNCrxsr2Kru4OiyeE3GIC80idbBWv0d4O3k46EU4kbHRu2QPYERHgPe9R9SUJq1aLEtHtTvMtjL0Z7254mN2fHFvn_yIFwi2eW825kSN6JGhJR_AEzS_6KBFygo9It--9G8toTfmF2sVP9KjuJZaW6xhs5ES46CZQXXVIUIkdHP-UPMshIdSTmqZTlTkXBAkfhp0dSPN-EfY0IYAhQmJzO8coi2UgmTh8Vmb9K2Ftv2cR3RrXIhU51F_jUgUVlxcArng1hBZv7lwpszUqXZKI499WFmZzQJoeJPJKIKVFs58Gz_Alt1wIFILX185BzF0RD-SDZpa_sJ_rZVsjYqbFs8ItfYne2rsWdgaGNJ-8JMBS90nRo_0kL2i7f9uKcUWGdWWJnOXAaIX0FOAuoxYCaX1VEE6sd7mfS_Z8NDEdg5bAPNBXLWdrLYP3vpc3bPlA6ulyvF3RQGjLYieP1ZP5umJ13faYPyY290kbQfPYAtkl0hr5pSMYdRH7KaFstsqMYF7LOt9IvhFKkzFyk8ZLTyMnRFduCbjdYPGgDDhhprU5Il_en1Fqu9V6YWlVuhQpFuPGfTIqyiBNbVyAmGEYxwCdlW3acDfkaEN-_hTzqK5Qc6kgAK5JqJb1gETgR8YdNdRdERDqVb5eKeiQlhLGXCP9mSh_I5aUzU92Ae_7nCo0dgQsh-T1_q__Q4kXwbJHGdsdHFokdfpc0ndFA336lUjEeekz-cE5QkDfWvjomORtkzunarQ8K9x1XBJBHXVAnzwGe_MxYoncGFdZHRbkQPBqQBUagMo3D2mdkG1f2hJQ2H3d3w1MbxZ2BATNlfLwWsBFF_KnWnhnI5bZ_y1Xe5Yw4RtRpb1D3e49pW7SmV74IJlxXMH_7uIzz6EumEZ99iul5AFkxI5Agv3Rmjp6ZWI-x1-XulXoTu66a909qum3KpHp9JPLbn1PgpDk3j22rYRiQy6UKd-vvI-avmaUOhWqBHnYyRtBIWrQJSUPzMRTepR42-DQMz_idGyiH8cZIGhwVJBZNIWazs4AGHsAAm24wyH5VfjT6PSZ_SB9LsrS3ZodXq2648cl5nncvotLq63B_-nYBDvWtJJ9rTWFD8SFsE7Sukz4sGjm4iDzznCKjki7rWO82PB8XOB2JVG1kpi1A_KwbOIIi-rsV6kLv5iUNjwKX6FZOAfC54sMlk3KnFgfHQPdodDP0zuNshvdcnYHkWgIG6YxdcC9ag_t2RiM4OWLHcVSkMMw5Aw_sDY8MuIn0uJYnSZdi4b4CFFYl_QRUEq4aY89mtJxKeUsT69L7jBK2AaiQHJEfqYSLGvZ5u1Tbo9hXfMEt1nil39vSx-bNcRSEBCpFLbbOZmjp97aYayMTknKYWuGSoUjXGNZM-LGnjxyUNGIMZlYKmOHTBC1m40gmM0NYdsqke19DMaVyCLgcXf94RLssz_6M0r3Ply8Mfqix4d0G9RIsCStQrEtG2lGPKAPr6leVRzzfULrr1KsTkJdqmkDJzdLbKjTvFcb-ky99rCqKJwUsgStepvWIX5MsruP0Zn7O4Xm5ZLnyy_K19YYMBdfc0WllXJo4p15MoM5tQ1tsEjgCmp7olncqTujDx3SoPsspTfZTEM_bQSeB5AQFowTq6iEY-oLbUE5VGMQ7QXODIRzlMaNCWo-GpbtGjgd3FYsd9DiM5LEpDHnZ_KnpQYHmTitrbvaOYaB2vxP4q2M34koV8IBVkQGsV7trn7zFxKOlezHp4YcX65gB8dypD2loDxsM3AlQ_gxKVD2fHCGQIpFdJiEyU1PRM6HqZjApeWCMcEwHwjZUdrcZnMf3lmrM63m0jyxqIN0T_mNbH5RPqecbr0o19lfH03uR-9sZRUnvGx80NAmjB6IeaYbKnddrVT8mMiNlzf83Q7ytdGKmTspO-JZEhO7cqP2GfrvAc1bhe9qjITyBxCr_maEmk0d7u_r4JRS-9tyWUZxq8zwIYb3BBBa7dR_eQTRSJNRx2berI661ZsX5L5PJVSKiv3IEGYgqrYZ03SToUo-c97O1uqI0zjZ-Wu6c0J0OKtzTuxhkdX_4OXH-6vBD9KEHMHx88HDA-NGs-jj1fSdatZFOT_9Kku2LzbzlMycDSjUnKfoPlKyGuGRSkQR6gVCs2Rl6uo7QmL5MQAVV46wawQrTgTscCBDlWo"}"##
private let macJson = ##"{"deviceId":"2FTax7qomGgcMRy1jDaGqg","name":"MacBook","platform":"macos","ecdhPublicKey":"BLozA7osAlU-__pKdpHiimV357iQH4mJpwzR1wvZVCTpVG4zDjl1ca5SpV305tSIDSlyZjZsovlJvq1cbghTcFA","signingPublicKey":"BMs5mihi3W6vKjV5ZYyCsTzYACP6eJ-0NgM-1CmM6q5-9O-TCacpyec9pE9byc_fdgii1QueoGA86eF4_GH41oU"}"##
private let letterJson = ##"{"v":1,"epk":"BLVpV0VJTDOTc8tSN3AINBytUhipfgl2M2k0qR4gps4_lbZJra4D6TmaLOKKlNo91a7CDkySVP2XgUXuFnixTpw","kct":"usvboxE0cLExqtSAoWxRnhVpKiwgsAriwZYF2YWxv85Bzm6HRHZ14Y3blulihb5YdKcvaIkYCClVvCeIM2wWnN0tm7qgS8Nx_0mOb5eWjz4ROJDkGj-aGvLgy5hYY2PTHwk70RwgcjpWsuxWmiFLVi5uN6TBSsQuq2ROym55i4jDygDIj-Z2f9XWRpuFY5duaiOWZH9KfN36DBgd5mqn8XFACae7AFIHASXj-a-pROKeBkSRZRg4TGJO5BITo1TU6bM3ZMF6svlHbLXwO81mVh0zbn2WKQ2GSMNnpdfotApioLb2BgaHs1kjarHs2hv9Kakr64ntSd7JPbNHnTOYov79QMIwZOBVZwjQUm5QH8P7edFxmXLkYev7AbpxljPcb2BuDURLJNeDa4zLi8KxzoWn1wPb-SfolKNrJ3IbcfsrYcLMTDAzeLiexRpHqs4ii_boZMbV4YfttpTMVvAuMNT-WmNw18BgiLQQMOUejB35P87UXWTP4QC70CQ7owTD0ZkvPgghfFflFO86buzkYdGPSBAuzXjyWOrIk0nf31jed3dphxNGnwmFxJ84JzTIU-RieyLOHqNo9Hx1HmvsYejII89mu8jqOMD_ETWrkKok6maPs6SjD5Thg-Zm1zvetjsbafXgedqtsARoD49MJFCWzq-VM4eyIrv4-hZGWQ0N11K2ksqafl-JshFR_f_psHVsUspWYJPhz0e1qozuAnGTQYZ5tdjYvA9ANboNHcxKD23I4KD1HYDWF2PblQRqnw5bDTF39Z06_x4Ly8n2Uv4Jp2YRisPeckG8TGnL0RvC1RXoaZgx6wid9rDPBqD2dbKLJvj_wUwdUDaFAzow585hdt7SgTfP_I7WDYRIa2-ybdj8IzaLbWaEzoQw74es0mdQojqt-ODqaEBzLaknrYE586TOUedDHJxb12q7-i8iIa_O5hjxsUTYV-fy-mh4EOcWxT7UhURoi_zvhqwv2zxlgKh4J4auJrrsSNbHHoBD6U6Ohz9Z5fJCs8JmS23x2XkvHwvyd2iBJPSxrxn9VD7aM9vzSIar1wEbbyPemFm_fqswY82XegccqgugeW02ftarLT3joUyeGc4qbBF6sJhlfD4wrkeE6o6qYusJvhxk_vkiUHc-WDitisPpTEVuLW-ZE8SvfxKSCnUivLiupg8O9gQ9ltnAfqZBhUQ7N1bP8i50dnkmv4eLb3IqUTAnCrtRVICfvpdLTdmWm_jjRia1n1IW4_ku6-wqcWHFXxB_tIa25vWmoTnQpTMWw1ZViNFtwg8wtY_mNPNxAMK6iSmMf6kG3J5bOCrJzG4Ji1TkWdm_cP79-C9x-1I3U1G5dciDBz2Crx2tawvbvjashJEVZY8BMzRbND9kfnRBJAC5cnodi-T4NKhG4H3D3skFXqd40L_Au2m2qEQC83X5Cg1L82Jyp3EA2y5zUCDMzFMQ9IJnWWcJe50euUvL8CYzCUHsfBO3SNgJFKEeAczAtfJMMZutGcaFvCGcybW6-tD-SP4JSkB0pS1_1jjFn1r0QL8B1SYSs73EkC9EwzM5CST214h5WBz8OHl37rr8m5s6OKuQ19i3yB3w91bolgGEQuTaamLDIUhoQ4a4h7AxNxk5LbhF8YPvY1sinIBW52XRGjGfZA8s45LkSxVr0ZorhDEclXvRrXqKCdSQWxJ43Whc4STn4huWhCDwLvOU1l6shkLOHE2RJqrkeaxrMAxBlSBym8rnr-3orRe_dOaI8FV7tM1EeAuVBziDEt2re2Bh5uWrVjRYO0E-PjchUZX5nJOLsW6LDFz5_b8ORlDJeRgD4zdxB2kFiPMriooAVqasY99KbboUyCWo1P88mXIK5H2jaKk82ljHYAiqEf6lSpRKaiSwrgtSh6JXbKtAk_BUiKbgabi8QHc8c0L64kj-8cFlclae4uiPzUtoKUAd0BD-taI8jNaxCduupOiANqvoQanu1LwxXjIy4jf4SR_fyrMkx90n2irEyQN6Ve0oT2-JRlmSNnJIFgXyrJFyv0r4HXGlVd3SC0tIV7FGT4CiL8tVRaXGd94rrr387CD7Rr3u-LZ73Lao2xTvD6umMlE","sid":"jXoezdTzZE7mL54XjtjzVZFNVHtIcNXxsoUPqdkqtbY1ogh6Zt-aBRJTAA3l0mvip2975gg37SFgACp6sMuQ7X8g1aJ8hU849ztUKTDDkhei8zcmAb0RfKIeSTyQwnz_zzaBFrW5nxE6efJgbqZwySe0IBqPCyLYuuV_yADhR1iwKh-1GozSl6h8EYfRvhH5VZEZq7JbRxR8O2glbhtfKefBEBxZCrE7iOUuCcJ1pNoi7scgcxFQP23-3ViU534hqJPUfbyzq-MbNRDexSFzKx1NEQsAfue4t26TXGrpKWfcQESmZ76lKyA-lEVkOempxePajHv2Cq6oBc4ZlJqQT8Vwfxkt_9rQ5051xAu8UXjar6C94y7zQNzFAYd5wOIXTVzNeH-C-k5wJw_gG1hmz6lBSXPWsh86c85ecQ","ct":"Ouag1JmWYnkUyhPaYDTODanWk22bf1r2SRTGrQORI2hiqkNGv0yrxYUumeZZPy-XfJE4_Zcwx4ZGHtdyZ_0UWe9cJk0T6d8ZUr4RxCSag6l06_bahK9ATlJ04jMjwo1_Sc_XchFQJRHUrlmGmb3wpNVku1Xfym7Z3O9jzi2UtODnOQi_U9m7JvVUI6G13JuJ3gLcdDevt9qIQEko-gAcPaW1-_KYnsRGf67gghCrdvCK9Tm2WBwEzVmLkR9yJdsexvDkhykmtdaNeKcgfO44fRL0ybmJHzkTUag4463TahTodW39EpwcxZTSfsMEz7A9NFlEG3giMMJjR9nR-sza96Rk2Xxms-IjIdQ7Ohm9ewNV7LRgFS0rSLAEC_rtZykMfEM-k6o0CiHDzsslb3SVx-rurk4A4bO6WWwW7YP7uLsIZXEP2Zc"}"##
/// Aynı Mac'in aynı iPhone'a klasik mühürle (ECDH P-256) yazdığı mektup: ML-KEM anahtarı açılamayan iPhone da açar.
private let klasikJson = ##"{"v":1,"epk":"BLI9z9M92S5UWgJjxvQYpx_iXlatUALAvzbntKgVz1ufdB3FkGbPsdIjSe9buayGvlOQfZg0ni5oXbMkYwwFZXU","sid":"KyjfEs71x7buX_d6LJTEqXqG9lmESYM6S7vEbdp43ble3ridQWOtaavtpiwR3vVjrKHAstmv-WnByITuO7EjrX7oa_QC82YFaiYeMk2pyQj__kwPuR0Gi403dnqXCMbSh58NdnFMOZypTIOQs1MTstEH5H8O9_IfbXJlUzTu6o8np6Hiww2zp44LN7oMBaEosgcJTd441OB4eQemT1n7-JCyAKB6xnOBg0440bzrizMBRI94cY0UKa9jBotx4_6tPzfUPeNlczZ9lFk7ZuGVgzqouhC8BTNpKo-PHLxjeffNhSsdkyJsqlNP5n5RNZ7eANSD9GB_jhxOCfjviFMFrTlC6JaqDKbSGIaytPQQ8neUlQtekNaepWfmtEUeswY1wWgmR2hCOvZiVq31tvaAmKo0yJy4VN5dCBQnTQ","ct":"Lc_gkFInhdWMQgOLiC7NeiBm5VvjR4yC__Y3Bp4kpzItn0LjNgpckr7HTBGk1cW6OLqlUINpdSirLL61pNLpKcQma8CeWHf_4UzLEogQpdRLW_PZdo6r29WCs6fz0YZYN-c14RHAyZaSv4YXNnhNueWa_J1WVo132borfBm-syBeL1tZD3zJ95VFCwpCT69oU536rNd1ECCKAuB7bPGXbKq5Y9GWcNQaKre7LqRjMhIcJDy_yKVgMGDF5PjShzqrhIVo2pUtzyiO0RD036cROfagsr8MbhgxDob6UCZMrGmX422dV9vnjtwjqjbHlEIRdQ6dus40YJl8aIoADW45IXd27-TSDFFiUbJfG5CrTy44X3PDU_wNPzEqKMq-zfXeUK_SER735wLonPvjpWsVoWKgon7Ff_Qmp1C8m1yyoRmcbjh7XRE"}"##
private let recordHlc = "001790000000000:000001:2FTax7qomGgcMRy1jDaGqg"

private func object(_ json: String) -> Any? {
    try? JSONSerialization.jsonObject(with: Data(json.utf8))
}

final class KarmaMuhurTests: XCTestCase {
    private var mac: DevicePublicInfo { DevicePublicInfo(json: object(macJson))! }

    private func requireMlKem() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-KEM-1024'i macOS 26 / iOS 26 ister.") }
    }

    func testKarmaMühürlüMektupML_KEMAnahtarıylaAçılmalı() throws {
        try requireMlKem()
        let keys = try DeviceKeys(keysJson: iphoneKeys, kemJson: kemJson)
        XCTAssertEqual(keys.deviceId, iphoneId)
        XCTAssertNotNil(keys.kem)
        XCTAssertNotNil((object(letterJson) as? [String: Any])?["kct"])

        let opened = try Envelope.open(object(letterJson), recipient: keys, trusted: [mac])
        let records = try UpdateLetter.records(opened.plaintext)

        XCTAssertEqual(opened.sender.deviceId, mac.deviceId)
        XCTAssertEqual(records.map(\.id), ["kuantum-kaydi"])
        XCTAssertEqual(records[0].hlc, recordHlc)
        XCTAssertEqual(records[0].entry?.username, "deniz@ornek.com")
        XCTAssertEqual(records[0].entry?.host, "github.com")
        XCTAssertEqual(try UpdateLetter.credential(id: "kuantum-kaydi", hlc: recordHlc, in: opened.plaintext)?.password, "kuantum-gizli-1")
    }

    func testML_KEMAnahtarıOlmadanKarmaMühürAçılmamalı_ECDHYetmez() throws {
        try requireMlKem()
        let ecdhOnly = try DeviceKeys(keysJson: iphoneKeys)
        XCTAssertNil(ecdhOnly.kem)
        XCTAssertThrowsError(try Envelope.open(object(letterJson), recipient: ecdhOnly, trusted: [mac])) { error in
            XCTAssertEqual(error as? PostaFailure, .unreadable)
        }
        // Başka bir adla şifrelenmiş ya da bozuk depo anahtar sayılmaz
        var blob = object(kemJson) as! [String: Any]
        blob["ciphertext"] = String((blob["ciphertext"] as! String).dropFirst(4))
        let corrupt = String(decoding: try JSONSerialization.data(withJSONObject: blob), as: UTF8.self)
        XCTAssertNil(try DeviceKeys(keysJson: iphoneKeys, kemJson: corrupt).kem)
    }

    /// Geçiş: uzantı, uygulama ilk açılışta yeni (ML-KEM-1024) anahtarı yazmadan önce eski depoyu görebilir. Eski çift anahtar
    /// sayılmaz, hiçbir şey çökmez: karma mühürlü mektup açılmaz, klasik mühürlü mektup açılır.
    func testEskiBoyutluML_KEMDeposuAnahtarSayılmamalı_KlasikMektupAçılmalı() throws {
        try requireMlKem()
        let keys = try DeviceKeys(keysJson: iphoneKeys, kemJson: eskiKemJson)
        XCTAssertEqual(keys.deviceId, iphoneId)
        XCTAssertNil(keys.kem)
        XCTAssertThrowsError(try Envelope.open(object(letterJson), recipient: keys, trusted: [mac])) { error in
            XCTAssertEqual(error as? PostaFailure, .unreadable)
        }
        XCTAssertNil((object(klasikJson) as? [String: Any])?["kct"])
        let opened = try Envelope.open(object(klasikJson), recipient: keys, trusted: [mac])
        XCTAssertEqual(try UpdateLetter.credential(id: "kuantum-kaydi", hlc: recordHlc, in: opened.plaintext)?.password, "kuantum-gizli-1")
        // Yeni anahtarla da klasik mektup açılır
        XCTAssertNoThrow(try Envelope.open(object(klasikJson), recipient: DeviceKeys(keysJson: iphoneKeys, kemJson: kemJson), trusted: [mac]))
    }

    func testKurcalananKarmaMühürReddedilmeli() throws {
        try requireMlKem()
        let keys = try DeviceKeys(keysJson: iphoneKeys, kemJson: kemJson)
        let original = object(letterJson) as! [String: Any]
        var tampered = original
        var kct = Array(original["kct"] as! String)
        kct[kct.count / 2] = kct[kct.count / 2] == "A" ? "B" : "A"
        tampered["kct"] = String(kct)
        var stripped = original
        stripped.removeValue(forKey: "kct")

        for envelope in [tampered, stripped] {
            XCTAssertThrowsError(try Envelope.open(envelope, recipient: keys, trusted: [mac])) { error in
                XCTAssertEqual(error as? PostaFailure, .unreadable)
            }
        }
        XCTAssertThrowsError(try Envelope.open(original, recipient: keys, trusted: [])) { error in
            XCTAssertEqual(error as? PostaFailure, .untrusted)
        }
    }
}
